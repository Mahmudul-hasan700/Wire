"use client";

import { Trash2, Plus } from "lucide-react";
import type { KeyValuePair } from "@/lib/types";
import { genId } from "@/lib/utils";

interface KeyValueTableProps {
  rows: KeyValuePair[];
  onChange: (rows: KeyValuePair[]) => void;
  keyPlaceholder?: string;
  valuePlaceholder?: string;
  addLabel?: string;
}

/**
 * Flexbox-based (not CSS grid) so it can never silently collapse a column on
 * narrow viewports. Each row wraps to two lines below `sm` if needed instead
 * of squeezing text into zero-width columns.
 */
export function KeyValueTable({
  rows,
  onChange,
  keyPlaceholder = "key",
  valuePlaceholder = "value",
  addLabel = "Add row",
}: KeyValueTableProps) {
  function updateRow(id: string, patch: Partial<KeyValuePair>) {
    onChange(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  function removeRow(id: string) {
    onChange(rows.filter((r) => r.id !== id));
  }

  function addRow() {
    onChange([...rows, { id: genId(), key: "", value: "", enabled: true }]);
  }

  return (
    <div className="w-full">
      {rows.length === 0 && (
        <p className="py-4 font-mono text-xs text-fg-dim">
          No entries yet — add one below.
        </p>
      )}

      <div className="flex flex-col gap-1.5">
        {rows.map((row) => (
          <div
            key={row.id}
            className="flex flex-col gap-1.5 rounded-md border border-border bg-surface-1 p-2 sm:flex-row sm:items-center sm:gap-2 sm:border-none sm:bg-transparent sm:p-0"
          >
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={row.enabled}
                onChange={(e) =>
                  updateRow(row.id, { enabled: e.target.checked })
                }
                className="h-3.5 w-3.5 shrink-0 accent-success"
                aria-label={`Enable row ${row.key || "empty"}`}
              />
              <input
                type="text"
                value={row.key}
                onChange={(e) => updateRow(row.id, { key: e.target.value })}
                placeholder={keyPlaceholder}
                className={`min-w-0 flex-1 rounded-sm border border-border bg-surface-2 px-2 py-1.5 font-mono text-xs text-fg placeholder:text-fg-dim focus:border-info focus:outline-none sm:flex-none sm:basis-[38%] sm:border-transparent sm:bg-transparent sm:hover:border-border ${
                  !row.enabled ? "opacity-50" : ""
                }`}
              />
              <button
                type="button"
                onClick={() => removeRow(row.id)}
                aria-label={`Remove row ${row.key || "empty"}`}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm text-fg-dim hover:bg-error-dim hover:text-error sm:hidden"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={row.value}
                onChange={(e) => updateRow(row.id, { value: e.target.value })}
                placeholder={valuePlaceholder}
                className={`min-w-0 flex-1 rounded-sm border border-border bg-surface-2 px-2 py-1.5 font-mono text-xs text-fg placeholder:text-fg-dim focus:border-info focus:outline-none sm:border-transparent sm:bg-transparent sm:hover:border-border ${
                  !row.enabled ? "opacity-50" : ""
                }`}
              />
              <button
                type="button"
                onClick={() => removeRow(row.id)}
                aria-label={`Remove row ${row.key || "empty"}`}
                className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-sm text-fg-dim hover:bg-error-dim hover:text-error sm:flex"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={addRow}
        className="mt-2 flex items-center gap-1.5 rounded-sm px-2 py-1 font-mono text-xs text-fg-muted hover:text-success"
      >
        <Plus className="h-3.5 w-3.5" />
        {addLabel}
      </button>
    </div>
  );
}
