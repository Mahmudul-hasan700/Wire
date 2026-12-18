"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Code2, Download, Save } from "lucide-react";
import { toast } from "sonner";
import { TopBar } from "@/components/top-bar";
import { Sidebar } from "@/components/sidebar";
import { InspectorPanel } from "@/components/inspector-panel";
import { CommandBar } from "@/components/command-bar";
import { TabStrip } from "@/components/tab-strip";
import { KeyValueTable } from "@/components/key-value-table";
import { BodyEditor } from "@/components/body-editor";
import { AuthEditor } from "@/components/auth-editor";
import { ScriptsEditor } from "@/components/scripts-editor";
import { SettingsEditor } from "@/components/settings-editor";
import { RequestTabs } from "@/components/request-tabs";
import { CurrentResponsePanel } from "@/components/current-response-panel";
import { SaveRequestDialog } from "@/components/save-request-dialog";
import { CurlImportDialog } from "@/components/curl-import-dialog";
import { CodegenDialog } from "@/components/codegen-dialog";
import { WorkspaceDialog } from "@/components/workspace-dialog";
import { RunnerDialog } from "@/components/runner-dialog";
import { MockDialog, newMockRule } from "@/components/mock-dialog";
import { useLocalStorageState } from "@/hooks/use-local-storage-state";
import {
  MAX_HISTORY_ENTRIES,
  SEED_COLLECTIONS,
  SEED_COLLECTION_ENTRIES,
  SEED_ENVIRONMENTS,
  SEED_HISTORY,
} from "@/lib/seed-data";
import {
  emptyDraft,
  sanitizeActiveEnvironmentId,
  sanitizeCollectionEntries,
  sanitizeCollections,
  sanitizeEnvironments,
  sanitizeHistory,
  sanitizeMocks,
  sanitizeTabsState,
} from "@/lib/storage-sanitizers";
import { executeDraft } from "@/lib/execute";
import { compactForHistory } from "@/lib/history";
import { buildCurlCommand } from "@/lib/curl-export";
import type { ParsedCurlRequest } from "@/lib/curl-import";
import type { ImportResult } from "@/lib/workspace";
import { genId } from "@/lib/utils";
import type {
  Collection,
  CollectionEntry,
  Environment,
  EnvVar,
  HistoryEntry,
  KeyValuePair,
  MockRule,
  RequestDraft,
  RequestTab,
  TabId,
  TabsState,
  WireConfig,
} from "@/lib/types";

const INITIAL_TABS: TabsState = {
  tabs: [{ id: "tab-initial", draft: emptyDraft(), loadedRequestId: null }],
  activeId: "tab-initial",
};

interface TabResponse {
  current: HistoryEntry | null;
  previous: HistoryEntry | null;
}

function isBlank(draft: RequestDraft): boolean {
  return (
    draft.url.trim() === "" &&
    draft.body === "" &&
    draft.params.length === 0 &&
    draft.headers.length === 0
  );
}

export default function WirePage() {
  const [history, setHistory] = useLocalStorageState<HistoryEntry[]>(
    "wire:history",
    SEED_HISTORY,
    sanitizeHistory,
  );
  const [collections, setCollections] = useLocalStorageState<Collection[]>(
    "wire:collections",
    SEED_COLLECTIONS,
    sanitizeCollections,
  );
  const [collectionEntries, setCollectionEntries] = useLocalStorageState<
    CollectionEntry[]
  >(
    "wire:collection-entries",
    SEED_COLLECTION_ENTRIES,
    sanitizeCollectionEntries,
  );
  const [environments, setEnvironments] = useLocalStorageState<Environment[]>(
    "wire:environments",
    SEED_ENVIRONMENTS,
    sanitizeEnvironments,
  );
  const [activeEnvironmentId, setActiveEnvironmentId] =
    useLocalStorageState<string>(
      "wire:active-environment",
      SEED_ENVIRONMENTS[0]?.id ?? "",
      sanitizeActiveEnvironmentId,
    );
  // Open request tabs (key kept from the single-draft era; old data is migrated by sanitizeTabsState).
  const [tabsState, setTabsState, tabsHydrated] =
    useLocalStorageState<TabsState>(
      "wire:draft",
      INITIAL_TABS,
      sanitizeTabsState,
    );
  const [mocks, setMocks, mocksHydrated] = useLocalStorageState<MockRule[]>(
    "wire:mocks",
    [],
    sanitizeMocks,
  );

  const [config, setConfig] = useState<WireConfig>({
    localMode: false,
    aiEnabled: false,
  });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<TabId>("params");
  const [loadingIds, setLoadingIds] = useState<Set<string>>(new Set());
  const [responses, setResponses] = useState<Record<string, TabResponse>>({});
  const [generating, setGenerating] = useState(false);

  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [saveDialogKey, setSaveDialogKey] = useState(0);
  const [curlImportOpen, setCurlImportOpen] = useState(false);
  const [curlImportKey, setCurlImportKey] = useState(0);
  const [codegenOpen, setCodegenOpen] = useState(false);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [runnerOpen, setRunnerOpen] = useState(false);
  const [mocksOpen, setMocksOpen] = useState(false);

  const controllersRef = useRef(new Map<string, AbortController>());

  const activeTab: RequestTab =
    tabsState.tabs.find((t) => t.id === tabsState.activeId) ??
    tabsState.tabs[0];
  const draft = activeTab.draft;
  const loadedRequestId = activeTab.loadedRequestId;
  const activeEnvironment =
    environments.find((e) => e.id === activeEnvironmentId) ?? environments[0];
  const activeResponse = responses[activeTab.id] ?? {
    current: null,
    previous: null,
  };

  // ── Config (local mode / assistant) ───────────────────────────────────────
  useEffect(() => {
    fetch("/api/config")
      .then((r) => r.json())
      .then((c: WireConfig) =>
        setConfig({ localMode: !!c.localMode, aiEnabled: !!c.aiEnabled }),
      )
      .catch(() => {});
  }, []);

  // Keep the server-side mock rules in sync with the saved ones.
  useEffect(() => {
    if (!config.localMode || !mocksHydrated) return;
    fetch("/api/mock-admin", {
      method: "PUT",
      headers: { "content-type": "application/json", "x-wire-client": "1" },
      body: JSON.stringify({ rules: mocks }),
    }).catch(() => {});
  }, [config.localMode, mocksHydrated, mocks]);

  useEffect(() => {
    const controllers = controllersRef.current;
    return () => controllers.forEach((c) => c.abort());
  }, []);

  // ── Draft helpers ─────────────────────────────────────────────────────────
  function patchDraft(patch: Partial<RequestDraft>) {
    setTabsState((s) => ({
      ...s,
      tabs: s.tabs.map((t) =>
        t.id === s.activeId ? { ...t, draft: { ...t.draft, ...patch } } : t,
      ),
    }));
  }

  function setActiveLoadedId(id: string | null) {
    setTabsState((s) => ({
      ...s,
      tabs: s.tabs.map((t) =>
        t.id === s.activeId ? { ...t, loadedRequestId: id } : t,
      ),
    }));
  }

  /** Opens a request in a new tab, or reuses the active tab when it's still empty. */
  function openInTab(newDraft: RequestDraft, loadedId: string | null) {
    setTabsState((s) => {
      const active = s.tabs.find((t) => t.id === s.activeId);
      if (active && isBlank(active.draft) && active.loadedRequestId === null) {
        return {
          ...s,
          tabs: s.tabs.map((t) =>
            t.id === s.activeId
              ? { ...t, draft: newDraft, loadedRequestId: loadedId }
              : t,
          ),
        };
      }
      const tab: RequestTab = {
        id: genId(),
        draft: newDraft,
        loadedRequestId: loadedId,
      };
      return { tabs: [...s.tabs, tab], activeId: tab.id };
    });
  }

  function newTab() {
    const tab: RequestTab = {
      id: genId(),
      draft: emptyDraft(),
      loadedRequestId: null,
    };
    setTabsState((s) => ({ tabs: [...s.tabs, tab], activeId: tab.id }));
    setActiveSection("params");
  }

  function closeTab(id: string) {
    controllersRef.current.get(id)?.abort();
    controllersRef.current.delete(id);
    setResponses((r) => {
      const next = { ...r };
      delete next[id];
      return next;
    });
    setTabsState((s) => {
      const remaining = s.tabs.filter((t) => t.id !== id);
      if (remaining.length === 0) {
        const tab: RequestTab = {
          id: genId(),
          draft: emptyDraft(),
          loadedRequestId: null,
        };
        return { tabs: [tab], activeId: tab.id };
      }
      if (s.activeId !== id) return { ...s, tabs: remaining };
      const idx = s.tabs.findIndex((t) => t.id === id);
      return {
        tabs: remaining,
        activeId: remaining[Math.min(idx, remaining.length - 1)].id,
      };
    });
  }

  // ── Environments ──────────────────────────────────────────────────────────
  function updateEnvironmentVars(env: Environment) {
    setEnvironments((prev) => prev.map((e) => (e.id === env.id ? env : e)));
  }
  function setActiveEnvVars(vars: EnvVar[]) {
    if (!activeEnvironment) return;
    const id = activeEnvironment.id;
    setEnvironments((prev) =>
      prev.map((e) => (e.id === id ? { ...e, vars } : e)),
    );
  }
  function createEnvironment(env: Environment) {
    setEnvironments((prev) => [...prev, env]);
  }
  function renameEnvironment(id: string, name: string) {
    setEnvironments((prev) =>
      prev.map((e) => (e.id === id ? { ...e, name } : e)),
    );
  }
  function deleteEnvironment(id: string) {
    setEnvironments((prev) => prev.filter((e) => e.id !== id));
  }

  // ── Sending ───────────────────────────────────────────────────────────────
  async function handleSend() {
    const tab = activeTab;
    const env = activeEnvironment;
    const trimmedUrl = tab.draft.url.trim();
    if (!trimmedUrl) {
      toast.error("Enter a URL first");
      return;
    }

    controllersRef.current.get(tab.id)?.abort();
    const controller = new AbortController();
    controllersRef.current.set(tab.id, controller);
    setLoadingIds((s) => new Set(s).add(tab.id));

    try {
      const result = await executeDraft(
        { ...tab.draft, url: trimmedUrl },
        env?.vars ?? [],
        controller.signal,
      );
      // A newer request in this tab (or closing the tab) supersedes this one.
      if (controllersRef.current.get(tab.id) !== controller) return;

      const entry = result.entry;
      if (env && result.envVars !== env.vars) {
        const envId = env.id;
        setEnvironments((prev) =>
          prev.map((e) =>
            e.id === envId ? { ...e, vars: result.envVars } : e,
          ),
        );
      }

      setResponses((r) => {
        const prev = r[tab.id]?.current ?? null;
        return {
          ...r,
          [tab.id]: {
            current: entry,
            previous:
              prev && prev.status !== null
                ? prev
                : (r[tab.id]?.previous ?? null),
          },
        };
      });
      if (entry.statusText !== "Cancelled") {
        setHistory((prev) =>
          [compactForHistory(entry), ...prev].slice(0, MAX_HISTORY_ENTRIES),
        );
      }

      if (entry.preRequestResult?.error) {
        toast.error("Pre-request script failed", {
          description: entry.preRequestResult.error,
        });
      }
      if (entry.statusText === "Cancelled") {
        // silent — the user (or a newer request) intentionally stopped this one
      } else if (entry.errorMessage && entry.status === null) {
        toast.error(entry.statusText || "Request failed", {
          description: entry.errorMessage,
        });
      } else {
        const testSuffix = entry.testResult
          ? ` · ${entry.testResult.tests.filter((t) => t.passed).length}/${entry.testResult.tests.length} tests passed`
          : "";
        toast.success(`${entry.status} ${entry.statusText}`, {
          description: `${entry.durationMs.toFixed(0)}ms · ${(entry.sizeBytes / 1024).toFixed(1)}KB${testSuffix}`,
        });
      }
    } finally {
      if (controllersRef.current.get(tab.id) === controller) {
        controllersRef.current.delete(tab.id);
        setLoadingIds((s) => {
          const next = new Set(s);
          next.delete(tab.id);
          return next;
        });
      }
    }
  }

  function handleCancel() {
    controllersRef.current.get(activeTab.id)?.abort();
  }

  // Keyboard shortcuts. useEffectEvent always sees the latest state (scripts,
  // environment, ...) without re-subscribing — fixes Ctrl+Enter using stale values.
  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
    const meta = e.metaKey || e.ctrlKey;
    if (meta && e.key === "Enter") {
      e.preventDefault();
      void handleSend();
    } else if (meta && e.key.toLowerCase() === "s") {
      e.preventDefault();
      setSaveDialogKey((k) => k + 1);
      setSaveDialogOpen(true);
    } else if (meta && e.key.toLowerCase() === "i") {
      e.preventDefault();
      setCurlImportKey((k) => k + 1);
      setCurlImportOpen(true);
    } else if (e.key === "Escape" && sidebarOpen) {
      setSidebarOpen(false);
    }
  });
  useEffect(() => {
    const handler = (e: KeyboardEvent) => onKeyDown(e);
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  // ── Sidebar actions ───────────────────────────────────────────────────────
  function loadHistoryEntry(entry: HistoryEntry) {
    const next: RequestDraft = entry.request
      ? { ...entry.request }
      : { ...emptyDraft(), method: entry.method, url: entry.url };
    openInTab(next, null);
    setSidebarOpen(false);
  }

  function loadCollectionRequest(entry: CollectionEntry) {
    const existing = tabsState.tabs.find((t) => t.loadedRequestId === entry.id);
    if (existing) {
      setTabsState((s) => ({ ...s, activeId: existing.id }));
    } else {
      const { id, name, updatedAt, ...rest } = entry;
      void name;
      void updatedAt;
      openInTab(rest, id);
    }
    setSidebarOpen(false);
    toast.success(`Loaded "${entry.name}"`);
  }

  function handleSaveRequest(
    name: string,
    collectionId: string,
    newCollectionName?: string,
  ) {
    const existing = loadedRequestId
      ? collectionEntries.find((e) => e.id === loadedRequestId)
      : null;
    if (existing && existing.name === name) {
      setCollectionEntries((prev) =>
        prev.map((e) =>
          e.id === existing.id ? { ...e, ...draft, updatedAt: Date.now() } : e,
        ),
      );
      setSaveDialogOpen(false);
      toast.success(`Updated "${name}"`);
      return;
    }

    const newEntry: CollectionEntry = {
      ...draft,
      id: genId(),
      name,
      updatedAt: Date.now(),
    };
    setCollectionEntries((prev) => [...prev, newEntry]);

    if (collectionId === "__new__" && newCollectionName) {
      setCollections((prev) => [
        ...prev,
        { id: genId(), name: newCollectionName, requestIds: [newEntry.id] },
      ]);
    } else {
      setCollections((prev) =>
        prev.map((c) =>
          c.id === collectionId
            ? { ...c, requestIds: [...(c.requestIds ?? []), newEntry.id] }
            : c,
        ),
      );
    }
    setActiveLoadedId(newEntry.id);
    setSaveDialogOpen(false);
    toast.success(`Saved "${name}"`);
  }

  function renameCollection(id: string, name: string) {
    setCollections((prev) =>
      prev.map((c) => (c.id === id ? { ...c, name } : c)),
    );
  }
  function deleteCollection(id: string) {
    const collection = collections.find((c) => c.id === id);
    setCollections((prev) => prev.filter((c) => c.id !== id));
    if (collection) {
      const ids = collection.requestIds ?? [];
      setCollectionEntries((prev) => prev.filter((e) => !ids.includes(e.id)));
    }
    toast.success("Collection deleted");
  }
  function renameRequest(id: string, name: string) {
    setCollectionEntries((prev) =>
      prev.map((e) => (e.id === id ? { ...e, name } : e)),
    );
  }
  function deleteRequest(id: string) {
    setCollectionEntries((prev) => prev.filter((e) => e.id !== id));
    setCollections((prev) =>
      prev.map((c) => ({
        ...c,
        requestIds: (c.requestIds ?? []).filter((rid) => rid !== id),
      })),
    );
    setTabsState((s) => ({
      ...s,
      tabs: s.tabs.map((t) =>
        t.loadedRequestId === id ? { ...t, loadedRequestId: null } : t,
      ),
    }));
    toast.success("Request deleted");
  }
  function duplicateRequest(id: string) {
    const source = collectionEntries.find((e) => e.id === id);
    if (!source) return;
    const copy: CollectionEntry = {
      ...source,
      id: genId(),
      name: `${source.name} copy`,
      updatedAt: Date.now(),
    };
    setCollectionEntries((prev) => [...prev, copy]);
    setCollections((prev) =>
      prev.map((c) =>
        c.requestIds?.includes(id)
          ? { ...c, requestIds: [...c.requestIds, copy.id] }
          : c,
      ),
    );
    toast.success(`Duplicated as "${copy.name}"`);
  }
  function handleClearHistory() {
    if (history.length === 0) return;
    setHistory([]);
    toast.success("History cleared");
  }

  // ── Import / export / extras ──────────────────────────────────────────────
  async function handleCopyCurl() {
    const curl = buildCurlCommand(
      { ...draft, url: draft.url || "https://" },
      activeEnvironment?.vars ?? [],
    );
    try {
      await navigator.clipboard.writeText(curl);
      toast.success("cURL command copied");
    } catch {
      toast.error("Couldn't copy to clipboard");
    }
  }

  function handleImportCurl(request: ParsedCurlRequest) {
    patchDraft({
      method: request.method,
      url: request.url,
      params: request.params,
      headers: request.headers,
      body: request.body,
      bodyType: request.bodyType,
      auth: request.auth,
    });
    setActiveLoadedId(null);
    setCurlImportOpen(false);
    setActiveSection(request.bodyType !== "none" ? "body" : "params");
    toast.success("Imported from cURL");
  }

  function applyImport(r: ImportResult) {
    setCollectionEntries((prev) => [...prev, ...r.entries]);
    setCollections((prev) => [...prev, ...r.collections]);
    setEnvironments((prev) => [...prev, ...r.environments]);
    setWorkspaceOpen(false);
    const parts = [
      r.entries.length &&
        `${r.entries.length} request${r.entries.length === 1 ? "" : "s"}`,
      r.collections.length &&
        `${r.collections.length} collection${r.collections.length === 1 ? "" : "s"}`,
      r.environments.length &&
        `${r.environments.length} environment${r.environments.length === 1 ? "" : "s"}`,
    ].filter(Boolean);
    toast.success(`Imported ${parts.join(", ") || "nothing"}`);
    if (r.environments.length && r.kind !== "wire")
      toast.message(
        "Imported environments appear in the environment switcher.",
      );
  }

  function saveResponseAsMock(entry: HistoryEntry) {
    let path = "/";
    try {
      path = new URL(entry.url).pathname || "/";
    } catch {
      /* keep "/" */
    }
    const headers: KeyValuePair[] = entry.contentType
      ? [
          {
            id: genId(),
            key: "content-type",
            value: entry.contentType,
            enabled: true,
          },
        ]
      : [];
    setMocks((prev) => [
      ...prev,
      newMockRule({
        method: entry.method,
        path,
        status: entry.status ?? 200,
        body: entry.responseBody,
        headers,
      }),
    ]);
    setMocksOpen(true);
    toast.success("Added a mock rule from this response");
  }

  async function generateTests() {
    const res = activeResponse.current;
    if (!res) return;
    setGenerating(true);
    try {
      const r = await fetch("/api/ai", {
        method: "POST",
        headers: { "content-type": "application/json", "x-wire-client": "1" },
        body: JSON.stringify({
          task: "tests",
          method: res.method,
          url: res.url,
          status: res.status,
          body: res.responseBody,
        }),
      });
      const data = (await r.json()) as { text?: string; error?: string };
      if (!r.ok || !data.text)
        throw new Error(data.error ?? "No response from the local model.");
      patchDraft({ testScript: data.text });
      toast.success("Test script generated — review it before relying on it");
    } catch (e) {
      toast.error("Couldn't generate tests", {
        description: e instanceof Error ? e.message : undefined,
      });
    } finally {
      setGenerating(false);
    }
  }

  const enabledParamsCount = draft.params.filter(
    (p) => p.enabled && p.key,
  ).length;
  const enabledHeadersCount = draft.headers.filter(
    (h) => h.enabled && h.key,
  ).length;
  const scriptsCount =
    (draft.preRequestScript.trim() ? 1 : 0) + (draft.testScript.trim() ? 1 : 0);
  const actionBtn =
    "flex w-fit items-center gap-1.5 rounded-md border border-border px-2.5 py-1 font-mono text-xs text-fg-muted hover:border-border-strong hover:text-fg";

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-bg">
      <TopBar
        environments={environments}
        activeEnvironmentId={activeEnvironment?.id ?? ""}
        onSelectEnvironment={setActiveEnvironmentId}
        onCreateEnvironment={createEnvironment}
        onRenameEnvironment={renameEnvironment}
        onDeleteEnvironment={deleteEnvironment}
        onOpenSidebar={() => setSidebarOpen(true)}
        onOpenWorkspace={() => setWorkspaceOpen(true)}
        onOpenRunner={() => setRunnerOpen(true)}
        onOpenMocks={config.localMode ? () => setMocksOpen(true) : undefined}
      />

      <div className="flex flex-1 overflow-hidden">
        <Sidebar
          history={history}
          collections={collections}
          collectionEntries={collectionEntries}
          open={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          onSelectHistory={loadHistoryEntry}
          onSelectRequest={loadCollectionRequest}
          onRenameCollection={renameCollection}
          onDeleteCollection={deleteCollection}
          onDeleteRequest={deleteRequest}
          onRenameRequest={renameRequest}
          onDuplicateRequest={duplicateRequest}
          onClearHistory={handleClearHistory}
        />

        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto flex max-w-4xl flex-col gap-4 p-3 sm:p-5">
            <RequestTabs
              tabs={tabsHydrated ? tabsState.tabs : INITIAL_TABS.tabs}
              activeId={
                tabsHydrated ? tabsState.activeId : INITIAL_TABS.activeId
              }
              loadingIds={loadingIds}
              onSelect={(id) => setTabsState((s) => ({ ...s, activeId: id }))}
              onClose={closeTab}
              onNew={newTab}
            />

            <div className="flex flex-col gap-2">
              <CommandBar
                method={draft.method}
                url={draft.url}
                loading={loadingIds.has(activeTab.id)}
                onMethodChange={(method) => patchDraft({ method })}
                onUrlChange={(url) => patchDraft({ url })}
                onSend={handleSend}
                onCancel={handleCancel}
              />
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCurlImportKey((k) => k + 1);
                    setCurlImportOpen(true);
                  }}
                  title="Import cURL (Cmd/Ctrl+I)"
                  className={actionBtn}
                >
                  <Download className="h-3 w-3" />
                  Import cURL
                </button>
                <button
                  type="button"
                  onClick={() => setCodegenOpen(true)}
                  title="Generate code (cURL, fetch, axios, Python, Go)"
                  className={actionBtn}
                >
                  <Code2 className="h-3 w-3" />
                  Code
                </button>
                <button
                  type="button"
                  onClick={handleCopyCurl}
                  title="Copy as cURL"
                  className={actionBtn}
                >
                  Copy cURL
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSaveDialogKey((k) => k + 1);
                    setSaveDialogOpen(true);
                  }}
                  title="Save request (Cmd/Ctrl+S)"
                  className={actionBtn}
                >
                  <Save className="h-3 w-3" />
                  Save request
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-border bg-surface-1">
              <TabStrip
                active={activeSection}
                onChange={setActiveSection}
                counts={{
                  params: enabledParamsCount,
                  headers: enabledHeadersCount,
                  scripts: scriptsCount,
                }}
              />
              <div className="p-3.5">
                {activeSection === "params" && (
                  <KeyValueTable
                    rows={draft.params}
                    onChange={(params) => patchDraft({ params })}
                    keyPlaceholder="param"
                    addLabel="Add param"
                  />
                )}
                {activeSection === "headers" && (
                  <KeyValueTable
                    rows={draft.headers}
                    onChange={(headers) => patchDraft({ headers })}
                    keyPlaceholder="header"
                    addLabel="Add header"
                  />
                )}
                {activeSection === "body" && (
                  <BodyEditor
                    body={draft.body}
                    bodyType={draft.bodyType}
                    formFields={draft.formFields}
                    graphqlVariables={draft.graphqlVariables}
                    onChange={patchDraft}
                  />
                )}
                {activeSection === "auth" && (
                  <AuthEditor
                    auth={draft.auth}
                    onChange={(auth) => patchDraft({ auth })}
                  />
                )}
                {activeSection === "scripts" && (
                  <ScriptsEditor
                    preRequestScript={draft.preRequestScript}
                    testScript={draft.testScript}
                    onChangePreRequest={(preRequestScript) =>
                      patchDraft({ preRequestScript })
                    }
                    onChangeTest={(testScript) => patchDraft({ testScript })}
                    onGenerateTests={
                      config.aiEnabled && activeResponse.current?.status != null
                        ? generateTests
                        : undefined
                    }
                    generating={generating}
                  />
                )}
                {activeSection === "settings" && (
                  <SettingsEditor
                    draft={draft}
                    localMode={config.localMode}
                    onChange={patchDraft}
                  />
                )}
              </div>
            </div>

            <div>
              <h2 className="mb-2.5 px-1 font-mono text-[11px] font-medium uppercase tracking-wider text-fg-dim">
                Response
              </h2>
              <CurrentResponsePanel
                key={activeResponse.current?.id ?? "none"}
                entry={tabsHydrated ? activeResponse.current : null}
                previous={activeResponse.previous}
                onSaveMock={config.localMode ? saveResponseAsMock : undefined}
              />
            </div>
          </div>
        </main>

        {activeEnvironment && (
          <InspectorPanel
            environment={activeEnvironment}
            onChangeEnvironment={updateEnvironmentVars}
            latestResponse={activeResponse.current}
          />
        )}
      </div>

      <SaveRequestDialog
        key={saveDialogKey}
        open={saveDialogOpen}
        collections={collections}
        defaultName={
          loadedRequestId
            ? (collectionEntries.find((e) => e.id === loadedRequestId)?.name ??
              "")
            : ""
        }
        onSave={handleSaveRequest}
        onClose={() => setSaveDialogOpen(false)}
      />

      <CurlImportDialog
        key={curlImportKey}
        open={curlImportOpen}
        envVars={activeEnvironment?.vars}
        onImport={handleImportCurl}
        onClose={() => setCurlImportOpen(false)}
      />

      <CodegenDialog
        open={codegenOpen}
        draft={draft}
        envVars={activeEnvironment?.vars ?? []}
        onClose={() => setCodegenOpen(false)}
      />
      <WorkspaceDialog
        open={workspaceOpen}
        collections={collections}
        entries={collectionEntries}
        environments={environments}
        onImport={applyImport}
        onClose={() => setWorkspaceOpen(false)}
      />
      <RunnerDialog
        open={runnerOpen}
        collections={collections}
        entries={collectionEntries}
        envVars={activeEnvironment?.vars ?? []}
        onEnvVars={setActiveEnvVars}
        onClose={() => setRunnerOpen(false)}
      />
      <MockDialog
        open={mocksOpen}
        rules={mocks}
        onChange={setMocks}
        onClose={() => setMocksOpen(false)}
      />
    </div>
  );
}
