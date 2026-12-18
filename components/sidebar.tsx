"use client";

import { useMemo, useState } from "react";
import {
  Search,
  X,
  FolderClosed,
  FolderOpen,
  History as HistoryIcon,
  Pencil,
  Trash2,
  ChevronRight,
  Copy,
} from "lucide-react";
import type { Collection, CollectionEntry, HistoryEntry } from "@/lib/types";
import { HistoryItem } from "./history-item";
import { methodClasses } from "@/lib/utils";
import { MAX_HISTORY_ENTRIES } from "@/lib/seed-data";

interface SidebarProps {
  history: HistoryEntry[];
  collections: Collection[];
  collectionEntries: CollectionEntry[];
  open: boolean;
  onClose: () => void;
  onSelectHistory: (entry: HistoryEntry) => void;
  onSelectRequest: (entry: CollectionEntry) => void;
  onRenameCollection: (id: string, name: string) => void;
  onDeleteCollection: (id: string) => void;
  onDeleteRequest: (id: string) => void;
  onRenameRequest: (id: string, name: string) => void;
  onDuplicateRequest: (id: string) => void;
  onClearHistory: () => void;
}

export function Sidebar({
  history,
  collections,
  collectionEntries,
  open,
  onClose,
  onSelectHistory,
  onSelectRequest,
  onRenameCollection,
  onDeleteCollection,
  onDeleteRequest,
  onRenameRequest,
  onDuplicateRequest,
  onClearHistory,
}: SidebarProps) {
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(
    new Set(collections.map((c) => c.id)),
  );
  const [renamingCollectionId, setRenamingCollectionId] = useState<
    string | null
  >(null);
  const [renamingRequestId, setRenamingRequestId] = useState<string | null>(
    null,
  );
  const [draftName, setDraftName] = useState("");

  const entriesById = useMemo(() => {
    const map = new Map<string, CollectionEntry>();
    collectionEntries.forEach((e) => map.set(e.id, e));
    return map;
  }, [collectionEntries]);

  const filteredHistory = useMemo(() => {
    if (!query.trim()) return history;
    const q = query.toLowerCase();
    return history.filter(
      (h) =>
        h.url.toLowerCase().includes(q) || h.method.toLowerCase().includes(q),
    );
  }, [history, query]);

  function toggleExpanded(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function startRenameCollection(id: string, currentName: string) {
    setRenamingCollectionId(id);
    setRenamingRequestId(null);
    setDraftName(currentName);
  }

  function startRenameRequest(id: string, currentName: string) {
    setRenamingRequestId(id);
    setRenamingCollectionId(null);
    setDraftName(currentName);
  }

  function commitCollectionRename(id: string) {
    const trimmed = draftName.trim();
    if (trimmed) onRenameCollection(id, trimmed);
    setRenamingCollectionId(null);
  }

  function commitRequestRename(id: string) {
    const trimmed = draftName.trim();
    if (trimmed) onRenameRequest(id, trimmed);
    setRenamingRequestId(null);
  }

  const q = query.trim().toLowerCase();

  const content = (
    <div className="flex h-full flex-col">
      <div className="p-3">
        <div className="flex items-center gap-2 rounded-md border border-border bg-surface-1 px-2.5 py-1.5">
          <Search className="h-3.5 w-3.5 shrink-0 text-fg-dim" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search requests..."
            aria-label="Search history and collections"
            className="min-w-0 flex-1 bg-transparent font-mono text-xs text-fg placeholder:text-fg-dim focus:outline-none"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-4">
        <div className="mb-4">
          <div className="flex items-center justify-between gap-1.5 px-2 pb-1.5">
            <div className="flex items-center gap-1.5">
              <HistoryIcon className="h-3 w-3 text-fg-dim" />
              <h2 className="font-mono text-[11px] font-medium uppercase tracking-wider text-fg-dim">
                History
              </h2>
            </div>
            {history.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (
                    window.confirm(
                      `Clear all ${history.length} history entries? This can't be undone.`,
                    )
                  ) {
                    onClearHistory();
                  }
                }}
                aria-label="Clear history"
                title="Clear history"
                className="rounded-sm p-0.5 text-fg-dim hover:text-error"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            )}
          </div>
          <div className="space-y-0.5">
            {filteredHistory.length === 0 && (
              <p className="px-2 py-3 font-mono text-xs text-fg-dim">
                {history.length === 0 ? "No requests sent yet" : "No matches"}
              </p>
            )}
            {filteredHistory.map((entry) => (
              <HistoryItem
                key={entry.id}
                entry={entry}
                onClick={() => onSelectHistory(entry)}
              />
            ))}
          </div>
          {history.length > 0 && (
            <p className="px-2 pt-1 font-mono text-[10px] text-fg-dim">
              Showing last {history.length} of {MAX_HISTORY_ENTRIES}
            </p>
          )}
        </div>

        <div>
          <div className="flex items-center gap-1.5 px-2 pb-1.5">
            <FolderClosed className="h-3 w-3 text-fg-dim" />
            <h2 className="font-mono text-[11px] font-medium uppercase tracking-wider text-fg-dim">
              Collections
            </h2>
          </div>

          {collections.length === 0 && (
            <p className="px-2 py-3 font-mono text-xs text-fg-dim">
              No collections yet — use &quot;Save&quot; on a request to create
              one.
            </p>
          )}

          <div className="space-y-1">
            {collections.map((col) => {
              const requests = (col.requestIds ?? [])
                .map((id) => entriesById.get(id))
                .filter((r): r is CollectionEntry => !!r)
                .filter(
                  (r) =>
                    !q ||
                    r.name.toLowerCase().includes(q) ||
                    r.url.toLowerCase().includes(q) ||
                    col.name.toLowerCase().includes(q),
                );

              if (
                q &&
                requests.length === 0 &&
                !col.name.toLowerCase().includes(q)
              )
                return null;

              const isOpen = expanded.has(col.id);

              return (
                <div key={col.id}>
                  <div className="group flex items-center gap-1 rounded-md px-1 hover:bg-surface-2/60">
                    <button
                      type="button"
                      onClick={() => toggleExpanded(col.id)}
                      className="flex min-w-0 flex-1 items-center gap-1.5 rounded-sm px-1 py-1.5 text-left"
                    >
                      <ChevronRight
                        className={`h-3 w-3 shrink-0 text-fg-dim transition-transform ${isOpen ? "rotate-90" : ""}`}
                      />
                      {isOpen ? (
                        <FolderOpen className="h-3.5 w-3.5 shrink-0 text-fg-dim" />
                      ) : (
                        <FolderClosed className="h-3.5 w-3.5 shrink-0 text-fg-dim" />
                      )}
                      {renamingCollectionId === col.id ? (
                        <input
                          autoFocus
                          value={draftName}
                          onChange={(e) => setDraftName(e.target.value)}
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => {
                            if (e.key === "Enter")
                              commitCollectionRename(col.id);
                            if (e.key === "Escape")
                              setRenamingCollectionId(null);
                          }}
                          onBlur={() => commitCollectionRename(col.id)}
                          className="min-w-0 flex-1 rounded-sm border border-info bg-surface-1 px-1.5 py-0.5 font-mono text-xs text-fg focus:outline-none"
                        />
                      ) : (
                        <span className="min-w-0 flex-1 truncate font-mono text-xs text-fg-muted">
                          {col.name}
                          <span className="ml-1.5 text-fg-dim">
                            ({requests.length})
                          </span>
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => startRenameCollection(col.id, col.name)}
                      aria-label={`Rename ${col.name}`}
                      className="shrink-0 rounded-sm p-1 text-fg-dim opacity-0 hover:text-fg group-hover:opacity-100"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteCollection(col.id)}
                      aria-label={`Delete ${col.name}`}
                      className="shrink-0 rounded-sm p-1 text-fg-dim opacity-0 hover:text-error group-hover:opacity-100"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>

                  {isOpen && (
                    <div className="ml-4 space-y-0.5 border-l border-border pl-1.5">
                      {requests.length === 0 && (
                        <p className="px-2 py-1.5 font-mono text-[11px] text-fg-dim">
                          Empty
                        </p>
                      )}
                      {requests.map((req) => (
                        <div
                          key={req.id}
                          className="group flex items-center gap-1 rounded-md px-1 hover:bg-surface-2/60"
                        >
                          <button
                            type="button"
                            onClick={() => onSelectRequest(req)}
                            className="flex min-w-0 flex-1 items-center gap-2 rounded-sm py-1.5 text-left"
                          >
                            <span
                              className={`shrink-0 rounded-sm border px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wide ${methodClasses[req.method]}`}
                            >
                              {req.method}
                            </span>
                            {renamingRequestId === req.id ? (
                              <input
                                autoFocus
                                value={draftName}
                                onChange={(e) => setDraftName(e.target.value)}
                                onClick={(e) => e.stopPropagation()}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter")
                                    commitRequestRename(req.id);
                                  if (e.key === "Escape")
                                    setRenamingRequestId(null);
                                }}
                                onBlur={() => commitRequestRename(req.id)}
                                className="min-w-0 flex-1 rounded-sm border border-info bg-surface-1 px-1.5 py-0.5 font-mono text-xs text-fg focus:outline-none"
                              />
                            ) : (
                              <span className="min-w-0 flex-1 truncate font-mono text-xs text-fg-muted group-hover:text-fg">
                                {req.name}
                              </span>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => onDuplicateRequest(req.id)}
                            aria-label={`Duplicate ${req.name}`}
                            className="shrink-0 rounded-sm p-1 text-fg-dim opacity-0 hover:text-fg group-hover:opacity-100"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => startRenameRequest(req.id, req.name)}
                            aria-label={`Rename ${req.name}`}
                            className="shrink-0 rounded-sm p-1 text-fg-dim opacity-0 hover:text-fg group-hover:opacity-100"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteRequest(req.id)}
                            aria-label={`Delete ${req.name}`}
                            className="shrink-0 rounded-sm p-1 text-fg-dim opacity-0 hover:text-error group-hover:opacity-100"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden w-64 shrink-0 border-r border-border bg-surface-1 md:block">
        {content}
      </aside>

      <div
        className={`fixed inset-0 z-40 md:hidden ${open ? "" : "pointer-events-none"}`}
        aria-hidden={!open}
      >
        <div
          onClick={onClose}
          className={`absolute inset-0 bg-black/60 transition-opacity ${
            open ? "opacity-100" : "opacity-0"
          }`}
        />
        <div
          className={`absolute inset-y-0 left-0 w-72 max-w-[85vw] border-r border-border bg-surface-1 shadow-2xl shadow-black/60 transition-transform ${
            open ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <div className="flex items-center justify-between border-b border-border px-3 py-2.5">
            <span className="font-mono text-xs font-semibold text-fg">
              Wire
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close sidebar"
              className="rounded-sm p-1 text-fg-dim hover:bg-surface-2 hover:text-fg"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {content}
        </div>
      </div>
    </>
  );
}
