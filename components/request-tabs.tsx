"use client";

import { Plus, X } from "lucide-react";
import type { RequestTab } from "@/lib/types";
import { methodClasses } from "@/lib/utils";

interface RequestTabsProps {
  tabs: RequestTab[];
  activeId: string;
  loadingIds: Set<string>;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onNew: () => void;
}

function titleOf(tab: RequestTab): string {
  const url = tab.draft.url.trim();
  if (!url) return "New request";
  try {
    const u = new URL(url);
    return (u.host + u.pathname).replace(/\/$/, "");
  } catch {
    return url.replace(/^https?:\/\//, "");
  }
}

export function RequestTabs({
  tabs,
  activeId,
  loadingIds,
  onSelect,
  onClose,
  onNew,
}: RequestTabsProps) {
  return (
    <div
      role="tablist"
      aria-label="Open requests"
      className="flex items-center gap-1 overflow-x-auto"
    >
      {tabs.map((tab) => {
        const active = tab.id === activeId;
        return (
          <div
            key={tab.id}
            role="tab"
            aria-selected={active}
            className={`group flex max-w-[220px] shrink-0 items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-[11px] ${
              active
                ? "border-border-strong bg-surface-2 text-fg"
                : "border-transparent text-fg-dim hover:bg-surface-1 hover:text-fg-muted"
            }`}
          >
            <button
              type="button"
              onClick={() => onSelect(tab.id)}
              className="flex min-w-0 items-center gap-1.5"
            >
              <span
                className={`shrink-0 rounded border px-1 text-[9px] font-bold ${methodClasses[tab.draft.method]}`}
              >
                {tab.draft.method}
              </span>
              <span className="truncate">{titleOf(tab)}</span>
              {loadingIds.has(tab.id) && (
                <span
                  className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-info"
                  aria-label="sending"
                />
              )}
            </button>
            <button
              type="button"
              onClick={() => onClose(tab.id)}
              aria-label="Close tab"
              className="rounded p-0.5 text-fg-dim opacity-60 hover:bg-surface-3 hover:text-fg group-hover:opacity-100"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        );
      })}
      <button
        type="button"
        onClick={onNew}
        aria-label="New request tab"
        title="New request tab"
        className="shrink-0 rounded-md p-1.5 text-fg-muted hover:bg-surface-2 hover:text-fg"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
