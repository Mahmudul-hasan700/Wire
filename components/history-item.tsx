"use client";

import type { HistoryEntry } from "@/lib/types";
import {
  formatRelativeTime,
  methodClasses,
  statusTone,
  statusToneClasses,
} from "@/lib/utils";

interface HistoryItemProps {
  entry: HistoryEntry;
  active?: boolean;
  onClick: () => void;
}

export function HistoryItem({ entry, active, onClick }: HistoryItemProps) {
  const tone = statusTone(entry.status);
  const cls = statusToneClasses[tone];

  let path = entry.url;
  try {
    const u = new URL(entry.url);
    path = u.pathname + u.search;
  } catch {
    // keep raw url
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className={`group flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors ${
        active ? "bg-surface-2" : "hover:bg-surface-2/60"
      }`}
    >
      <span
        className={`shrink-0 rounded-sm border px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wide ${methodClasses[entry.method]}`}
      >
        {entry.method}
      </span>
      <span className="min-w-0 flex-1 truncate font-mono text-xs text-fg-muted group-hover:text-fg">
        {path}
      </span>
      <span
        className={`shrink-0 font-mono text-[10px] font-semibold opacity-0 transition-opacity group-hover:opacity-100 ${cls.text}`}
      >
        {entry.status ?? "ERR"}
      </span>
      <span className="shrink-0 font-mono text-[10px] text-fg-dim group-hover:hidden">
        {formatRelativeTime(entry.timestamp)}
      </span>
    </button>
  );
}
