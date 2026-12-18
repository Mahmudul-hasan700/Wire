"use client";

import type { TabId } from "@/lib/types";

const TABS: { id: TabId; label: string }[] = [
  { id: "params", label: "Params" },
  { id: "headers", label: "Headers" },
  { id: "body", label: "Body" },
  { id: "auth", label: "Auth" },
  { id: "scripts", label: "Scripts" },
  { id: "settings", label: "Settings" },
];

interface TabStripProps {
  active: TabId;
  onChange: (tab: TabId) => void;
  counts?: Partial<Record<TabId, number>>;
}

export function TabStrip({ active, onChange, counts = {} }: TabStripProps) {
  return (
    <div
      role="tablist"
      aria-label="Request sections"
      className="flex gap-1 overflow-x-auto border-b border-border px-1"
    >
      {TABS.map((tab) => {
        const isActive = tab.id === active;
        const count = counts[tab.id];
        return (
          <button
            key={tab.id}
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.id)}
            className={`relative shrink-0 whitespace-nowrap px-3 py-2.5 font-mono text-xs font-medium tracking-wide transition-colors ${
              isActive ? "text-fg" : "text-fg-dim hover:text-fg-muted"
            }`}
          >
            {tab.label}
            {!!count && (
              <span className="ml-1.5 rounded-full bg-surface-3 px-1.5 py-0.5 text-[10px] text-fg-muted">
                {count}
              </span>
            )}
            {isActive && (
              <span
                className="absolute inset-x-0 -bottom-px h-0.5 bg-info"
                aria-hidden="true"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
