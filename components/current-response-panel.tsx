"use client";

import { useMemo, useState } from "react";
import {
  ArrowRight,
  Clock,
  Copy,
  Download,
  FlaskConical,
  HardDrive,
  Search,
  Terminal,
} from "lucide-react";
import { toast } from "sonner";
import type { HistoryEntry } from "@/lib/types";
import {
  formatBytes,
  formatMs,
  methodClasses,
  statusTone,
  statusToneClasses,
} from "@/lib/utils";
import { queryJsonPath } from "@/lib/json-path";
import { diffLines } from "@/lib/diff";
import { base64ToBytes, downloadBlob, guessFilename } from "@/lib/download";
import { StatusBadge } from "./status-badge";
import { JsonView } from "./json-view";
import { JsonTree } from "./json-tree";

interface CurrentResponsePanelProps {
  entry: HistoryEntry | null;
  /** The previous successful response of the same request tab, for the Diff view. */
  previous?: HistoryEntry | null;
  onSaveMock?: (entry: HistoryEntry) => void;
}

type BodyTab = "body" | "headers" | "diff";
type ViewMode = "tree" | "pretty" | "raw";

function ResponseHeadersTable({
  headers,
}: {
  headers: Record<string, string>;
}) {
  const rows = Object.entries(headers);
  if (rows.length === 0)
    return (
      <p className="font-mono text-xs italic text-fg-dim">
        No response headers
      </p>
    );
  return (
    <div className="space-y-1 font-mono text-xs">
      {rows.map(([k, v]) => (
        <div key={k} className="flex gap-2">
          <span className="shrink-0 text-json-key">{k}:</span>
          <span className="whitespace-pre-wrap break-all text-fg-muted">
            {v}
          </span>
        </div>
      ))}
    </div>
  );
}

function Highlighted({ text, query }: { text: string; query: string }) {
  const parts = useMemo(() => {
    const q = query.toLowerCase();
    const lower = text.toLowerCase();
    const out: { s: string; hit: boolean }[] = [];
    let i = 0;
    let hits = 0;
    while (i < text.length) {
      const j = hits < 2000 ? lower.indexOf(q, i) : -1;
      if (j === -1) {
        out.push({ s: text.slice(i), hit: false });
        break;
      }
      if (j > i) out.push({ s: text.slice(i, j), hit: false });
      out.push({ s: text.slice(j, j + q.length), hit: true });
      i = j + q.length;
      hits++;
    }
    return out;
  }, [text, query]);
  return (
    <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-fg">
      {parts.map((p, i) =>
        p.hit ? (
          <mark key={i} className="rounded-sm bg-redirect/40 text-fg">
            {p.s}
          </mark>
        ) : (
          <span key={i}>{p.s}</span>
        ),
      )}
    </pre>
  );
}

function countMatches(text: string, query: string): number {
  if (!query) return 0;
  const q = query.toLowerCase();
  const lower = text.toLowerCase();
  let n = 0;
  let i = 0;
  while ((i = lower.indexOf(q, i)) !== -1 && n < 2000) {
    n++;
    i += q.length;
  }
  return n;
}

function BodyView({ entry }: { entry: HistoryEntry }) {
  const binary = entry.bodyEncoding === "base64";
  const parsed = useMemo<unknown>(() => {
    if (binary || entry.responseBody.trim() === "") return undefined;
    try {
      return JSON.parse(entry.responseBody);
    } catch {
      return undefined;
    }
  }, [binary, entry.responseBody]);
  const isJson = parsed !== undefined;

  const [view, setView] = useState<ViewMode>(
    isJson && entry.responseBody.length < 200_000 ? "tree" : "pretty",
  );
  const [treeVersion, setTreeVersion] = useState(0);
  const [openDepth, setOpenDepth] = useState(2);
  const [path, setPath] = useState("");
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    if (!isJson || !path.trim())
      return {
        value: parsed as unknown,
        error: null as string | null,
        count: null as number | null,
      };
    try {
      const r = queryJsonPath(parsed, path);
      return {
        value: (r.length === 1 ? r[0] : r) as unknown,
        error: null,
        count: r.length,
      };
    } catch (e) {
      return {
        value: parsed as unknown,
        error: e instanceof Error ? e.message : "Invalid path",
        count: null,
      };
    }
  }, [isJson, parsed, path]);

  if (binary) {
    const ct = entry.contentType ?? "";
    if (/^image\//i.test(ct)) {
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`data:${ct.split(";")[0]};base64,${entry.responseBody}`}
          alt="Response preview"
          className="max-h-[420px] max-w-full rounded-md border border-border bg-surface-2"
        />
      );
    }
    return (
      <p className="font-mono text-xs text-fg-muted">
        Binary response ({ct || "unknown type"}, {formatBytes(entry.sizeBytes)}
        ). Use Download to save it.
      </p>
    );
  }
  if (entry.responseBody.trim() === "")
    return <p className="font-mono text-xs italic text-fg-dim">No body</p>;

  const prettyText = isJson
    ? (JSON.stringify(filtered.value, null, 2) ?? "")
    : entry.responseBody;
  const shownText =
    view === "raw" && !path.trim() ? entry.responseBody : prettyText;
  const searching = search.trim() !== "";
  const matches = searching ? countMatches(shownText, search) : 0;
  const effectiveView: ViewMode =
    searching && view === "tree" ? "pretty" : view;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex overflow-hidden rounded-md border border-border font-mono text-[11px]">
          {(isJson
            ? (["tree", "pretty", "raw"] as const)
            : (["pretty", "raw"] as const)
          ).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setView(m)}
              className={`px-2 py-1 capitalize ${effectiveView === m ? "bg-info-dim text-info" : "text-fg-muted hover:text-fg"}`}
            >
              {m}
            </button>
          ))}
        </div>
        {isJson && effectiveView === "tree" && (
          <>
            <button
              type="button"
              onClick={() => {
                setOpenDepth(99);
                setTreeVersion((v) => v + 1);
              }}
              className="font-mono text-[11px] text-fg-dim hover:text-fg"
            >
              Expand all
            </button>
            <button
              type="button"
              onClick={() => {
                setOpenDepth(0);
                setTreeVersion((v) => v + 1);
              }}
              className="font-mono text-[11px] text-fg-dim hover:text-fg"
            >
              Collapse
            </button>
          </>
        )}
        {isJson && (
          <input
            value={path}
            onChange={(e) => setPath(e.target.value)}
            placeholder="JSONPath  $.items[*].id"
            spellCheck={false}
            aria-label="JSONPath filter"
            className="min-w-[150px] flex-1 rounded-md border border-border bg-surface-2 px-2 py-1 font-mono text-[11px] text-fg placeholder:text-fg-dim focus:border-info focus:outline-none"
          />
        )}
        <div className="relative min-w-[120px] flex-1">
          <Search className="pointer-events-none absolute left-2 top-1.5 h-3 w-3 text-fg-dim" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search"
            aria-label="Search in response"
            className="w-full rounded-md border border-border bg-surface-2 py-1 pl-6 pr-14 font-mono text-[11px] text-fg placeholder:text-fg-dim focus:border-info focus:outline-none"
          />
          {searching && (
            <span className="absolute right-2 top-1.5 font-mono text-[10px] text-fg-dim">
              {matches}
              {matches >= 2000 ? "+" : ""} hits
            </span>
          )}
        </div>
      </div>
      {filtered.error && (
        <p className="font-mono text-[11px] text-error">
          JSONPath: {filtered.error}
        </p>
      )}
      {path.trim() && !filtered.error && (
        <p className="font-mono text-[11px] text-fg-dim">
          {filtered.count} match{filtered.count === 1 ? "" : "es"}
        </p>
      )}

      {searching ? (
        <Highlighted text={shownText} query={search} />
      ) : effectiveView === "tree" && isJson ? (
        <JsonTree
          value={filtered.value}
          openDepth={openDepth}
          version={treeVersion}
        />
      ) : effectiveView === "raw" && !path.trim() ? (
        <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-fg">
          {entry.responseBody}
        </pre>
      ) : (
        <JsonView raw={isJson ? prettyText : entry.responseBody} />
      )}
    </div>
  );
}

function DiffView({
  current,
  previous,
}: {
  current: HistoryEntry;
  previous: HistoryEntry;
}) {
  const lines = useMemo(() => {
    const fmt = (e: HistoryEntry) => {
      try {
        return JSON.stringify(JSON.parse(e.responseBody), null, 2);
      } catch {
        return e.responseBody;
      }
    };
    return diffLines(fmt(previous), fmt(current));
  }, [current, previous]);

  const changed = lines.some((l) => l.type !== "same");
  if (!changed)
    return (
      <p className="font-mono text-xs text-fg-dim">
        Identical to the previous response ({formatMs(previous.durationMs)}{" "}
        earlier run).
      </p>
    );

  // Collapse long unchanged runs to 3 lines of context.
  const out: React.ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    if (lines[i].type === "same") {
      let j = i;
      while (j < lines.length && lines[j].type === "same") j++;
      const run = lines.slice(i, j);
      if (run.length > 8) {
        run
          .slice(0, 3)
          .forEach((l, k) =>
            out.push(<DiffRow key={`${i}a${k}`} type="same" text={l.text} />),
          );
        out.push(
          <div
            key={`${i}s`}
            className="py-0.5 text-center text-[10px] text-fg-dim"
          >
            … {run.length - 6} unchanged lines …
          </div>,
        );
        run
          .slice(-3)
          .forEach((l, k) =>
            out.push(<DiffRow key={`${i}b${k}`} type="same" text={l.text} />),
          );
      } else {
        run.forEach((l, k) =>
          out.push(<DiffRow key={`${i}c${k}`} type="same" text={l.text} />),
        );
      }
      i = j;
    } else {
      out.push(<DiffRow key={i} type={lines[i].type} text={lines[i].text} />);
      i++;
    }
  }
  return (
    <div>
      <p className="mb-2 font-mono text-[11px] text-fg-dim">
        Changes since the previous response of this request tab
      </p>
      <div className="font-mono text-xs leading-relaxed">{out}</div>
    </div>
  );
}

function DiffRow({
  type,
  text,
}: {
  type: "same" | "add" | "del";
  text: string;
}) {
  const cls =
    type === "add"
      ? "bg-success-dim text-success"
      : type === "del"
        ? "bg-error-dim text-error"
        : "text-fg-dim";
  return (
    <div className={`flex whitespace-pre-wrap break-all px-1 ${cls}`}>
      <span className="w-4 shrink-0 select-none">
        {type === "add" ? "+" : type === "del" ? "−" : " "}
      </span>
      <span>{text}</span>
    </div>
  );
}

export function CurrentResponsePanel({
  entry,
  previous,
  onSaveMock,
}: CurrentResponsePanelProps) {
  const [bodyTab, setBodyTab] = useState<BodyTab>("body");

  if (!entry) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border py-16 text-center">
        <Terminal className="h-6 w-6 text-fg-dim" strokeWidth={1.5} />
        <div>
          <p className="font-mono text-sm text-fg-muted">No response yet</p>
          <p className="mt-1 font-mono text-xs text-fg-dim">
            Send a request to see it appear here
          </p>
        </div>
      </div>
    );
  }

  const tone = statusTone(entry.status);
  const cls = statusToneClasses[tone];
  const binary = entry.bodyEncoding === "base64";
  const canDiff = !!previous && !binary && previous.bodyEncoding !== "base64";
  const tabs: BodyTab[] = canDiff
    ? ["body", "headers", "diff"]
    : ["body", "headers"];

  function copy() {
    const text =
      bodyTab === "headers"
        ? JSON.stringify(entry!.responseHeaders, null, 2)
        : binary
          ? ""
          : entry!.responseBody;
    if (!text) return toast.error("Nothing to copy");
    navigator.clipboard.writeText(text).then(
      () => toast.success("Copied to clipboard"),
      () => toast.error("Couldn't copy to clipboard"),
    );
  }

  function download() {
    if (!entry) return;
    const name = guessFilename(entry.url, entry.contentType);
    if (binary)
      downloadBlob(
        name,
        base64ToBytes(entry.responseBody),
        entry.contentType || "application/octet-stream",
      );
    else
      downloadBlob(name, entry.responseBody, entry.contentType || "text/plain");
  }

  return (
    <div
      className={`animate-fade-up overflow-hidden rounded-lg border bg-surface-1 ${cls.border}`}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3.5 py-3">
        <span
          className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wider ${methodClasses[entry.method]}`}
        >
          {entry.method}
        </span>
        <StatusBadge status={entry.status} statusText={entry.statusText} />
        <span className="flex items-center gap-1 font-mono text-xs text-fg-muted">
          <Clock className="h-3 w-3" />
          {formatMs(entry.durationMs)}
        </span>
        <span className="flex items-center gap-1 font-mono text-xs text-fg-muted">
          <HardDrive className="h-3 w-3" />
          {formatBytes(entry.sizeBytes)}
        </span>
        <span
          className="min-w-0 flex-1 truncate font-mono text-xs text-fg-dim"
          title={entry.url}
        >
          {entry.url}
        </span>
      </div>

      {entry.redirects && entry.redirects.length > 0 && (
        <div className="border-t border-border px-3.5 py-2 font-mono text-[11px] text-fg-dim">
          <span className="text-redirect">
            Redirected {entry.redirects.length}×
          </span>
          <div className="mt-1 space-y-0.5">
            {entry.redirects.map((r, i) => (
              <div key={i} className="flex items-start gap-1 break-all">
                <ArrowRight className="mt-0.5 h-3 w-3 shrink-0" />
                {r}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="border-t border-border">
        {entry.errorMessage && entry.status === null ? (
          <div className="px-3.5 py-4">
            <p className="font-mono text-xs text-error">{entry.errorMessage}</p>
            <p className="mt-2 font-mono text-[11px] text-fg-dim">
              Check that the URL is reachable from the machine running Wire.
            </p>
          </div>
        ) : (
          <>
            {entry.errorMessage && (
              <p className="border-b border-border bg-redirect-dim px-3.5 py-2 font-mono text-[11px] text-redirect">
                {entry.errorMessage}
              </p>
            )}
            {entry.bodyTruncated && (
              <p className="border-b border-border bg-redirect-dim px-3.5 py-2 font-mono text-[11px] text-redirect">
                This stored history entry was shortened to save space. Re-send
                the request for the full body.
              </p>
            )}
            <div className="flex items-center justify-between border-b border-border px-3.5">
              <div className="flex gap-4">
                {tabs.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setBodyTab(t)}
                    className={`relative py-2 font-mono text-xs capitalize ${bodyTab === t ? "text-fg" : "text-fg-dim hover:text-fg-muted"}`}
                  >
                    {t === "headers"
                      ? `Headers (${Object.keys(entry.responseHeaders).length})`
                      : t}
                    {bodyTab === t && (
                      <span className="absolute inset-x-0 -bottom-px h-0.5 bg-info" />
                    )}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-3">
                {onSaveMock && !binary && (
                  <button
                    type="button"
                    onClick={() => onSaveMock(entry)}
                    title="Serve this response from the local mock server"
                    className="flex items-center gap-1.5 py-2 font-mono text-xs text-fg-dim hover:text-fg"
                  >
                    <FlaskConical className="h-3 w-3" />
                    Mock
                  </button>
                )}
                <button
                  type="button"
                  onClick={download}
                  className="flex items-center gap-1.5 py-2 font-mono text-xs text-fg-dim hover:text-fg"
                >
                  <Download className="h-3 w-3" />
                  Download
                </button>
                <button
                  type="button"
                  onClick={copy}
                  className="flex items-center gap-1.5 py-2 font-mono text-xs text-fg-dim hover:text-fg"
                >
                  <Copy className="h-3 w-3" />
                  Copy
                </button>
              </div>
            </div>
            <div className="max-h-[520px] overflow-auto px-3.5 py-3">
              {bodyTab === "body" && <BodyView entry={entry} />}
              {bodyTab === "headers" && (
                <ResponseHeadersTable headers={entry.responseHeaders} />
              )}
              {bodyTab === "diff" && previous && (
                <DiffView current={entry} previous={previous} />
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
