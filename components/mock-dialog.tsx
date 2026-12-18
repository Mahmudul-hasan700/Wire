"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, Copy, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { HttpMethod, MockRule } from "@/lib/types";
import { HTTP_METHODS } from "@/lib/types";
import { genId } from "@/lib/utils";
import { KeyValueTable } from "./key-value-table";
import { Modal, btnGhost, btnPrimary, inputCls } from "./modal";

interface Props {
  open: boolean;
  rules: MockRule[];
  onChange: (rules: MockRule[]) => void;
  onClose: () => void;
}

export function newMockRule(partial: Partial<MockRule> = {}): MockRule {
  return {
    id: genId(),
    enabled: true,
    method: "GET",
    path: "/hello",
    status: 200,
    headers: [
      {
        id: genId(),
        key: "content-type",
        value: "application/json",
        enabled: true,
      },
    ],
    body: '{ "message": "hello from wire" }',
    delayMs: 0,
    ...partial,
  };
}

export function MockDialog({ open, rules, onChange, onClose }: Props) {
  const [expanded, setExpanded] = useState<string | null>(rules[0]?.id ?? null);
  const base =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/mock`
      : "/api/mock";

  const update = (id: string, patch: Partial<MockRule>) =>
    onChange(rules.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title="Local mock server"
      footer={
        <>
          <button type="button" onClick={onClose} className={btnGhost}>
            Close
          </button>
          <button
            type="button"
            onClick={() => {
              const rule = newMockRule();
              onChange([...rules, rule]);
              setExpanded(rule.id);
            }}
            className={btnPrimary}
          >
            <Plus className="h-3.5 w-3.5" />
            Add rule
          </button>
        </>
      }
    >
      <p className="mb-3 font-mono text-xs text-fg-muted">
        Serve canned responses from this machine at{" "}
        <code className="text-json-key">{base}</code>. Call them from Wire (or
        any local app). Use <code className="text-json-key">:param</code>{" "}
        segments or a trailing <code className="text-json-key">*</code> in
        paths. The first matching enabled rule wins.
      </p>
      {rules.length === 0 && (
        <p className="rounded-md border border-dashed border-border py-8 text-center font-mono text-xs text-fg-dim">
          No mock rules yet.
        </p>
      )}
      <div className="space-y-2">
        {rules.map((r) => {
          const open = expanded === r.id;
          return (
            <div
              key={r.id}
              className="rounded-md border border-border bg-surface-1"
            >
              <div className="flex items-center gap-2 px-2.5 py-2">
                <input
                  type="checkbox"
                  checked={r.enabled}
                  onChange={(e) => update(r.id, { enabled: e.target.checked })}
                  aria-label="Enabled"
                  className="accent-success"
                />
                <button
                  type="button"
                  onClick={() => setExpanded(open ? null : r.id)}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left font-mono text-xs"
                  aria-expanded={open}
                >
                  {open ? (
                    <ChevronDown className="h-3 w-3 text-fg-dim" />
                  ) : (
                    <ChevronRight className="h-3 w-3 text-fg-dim" />
                  )}
                  <span className="shrink-0 text-fg-muted">{r.method}</span>
                  <span className="truncate text-fg">{r.path}</span>
                  <span className="shrink-0 text-fg-dim">→ {r.status}</span>
                </button>
                <button
                  type="button"
                  title="Copy URL"
                  onClick={() =>
                    navigator.clipboard
                      .writeText(
                        base + (r.path.startsWith("/") ? r.path : "/" + r.path),
                      )
                      .then(
                        () => toast.success("URL copied"),
                        () => toast.error("Couldn't copy"),
                      )
                  }
                  className="p-1 text-fg-dim hover:text-fg"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  title="Delete rule"
                  onClick={() => onChange(rules.filter((x) => x.id !== r.id))}
                  className="p-1 text-fg-dim hover:text-error"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              {open && (
                <div className="space-y-2.5 border-t border-border px-3 py-3">
                  <div className="flex flex-wrap gap-2">
                    <select
                      value={r.method}
                      onChange={(e) =>
                        update(r.id, {
                          method: e.target.value as HttpMethod | "ANY",
                        })
                      }
                      className={`${inputCls} w-28`}
                      aria-label="Method"
                    >
                      <option value="ANY">ANY</option>
                      {HTTP_METHODS.map((m) => (
                        <option key={m}>{m}</option>
                      ))}
                    </select>
                    <input
                      value={r.path}
                      onChange={(e) => update(r.id, { path: e.target.value })}
                      placeholder="/users/:id"
                      className={`${inputCls} min-w-[160px] flex-1`}
                      aria-label="Path"
                    />
                    <input
                      type="number"
                      min={100}
                      max={599}
                      value={r.status}
                      onChange={(e) =>
                        update(r.id, { status: Number(e.target.value) || 200 })
                      }
                      className={`${inputCls} w-20`}
                      aria-label="Status"
                    />
                    <input
                      type="number"
                      min={0}
                      max={10000}
                      value={r.delayMs}
                      onChange={(e) =>
                        update(r.id, { delayMs: Number(e.target.value) || 0 })
                      }
                      className={`${inputCls} w-24`}
                      aria-label="Delay in ms"
                      title="Delay (ms)"
                    />
                  </div>
                  <textarea
                    value={r.body}
                    onChange={(e) => update(r.id, { body: e.target.value })}
                    spellCheck={false}
                    placeholder="Response body"
                    className="h-28 w-full resize-y rounded-md border border-border bg-surface-2 px-3 py-2 font-mono text-xs text-fg placeholder:text-fg-dim focus:border-info focus:outline-none"
                  />
                  <KeyValueTable
                    rows={r.headers}
                    onChange={(headers) => update(r.id, { headers })}
                    keyPlaceholder="header"
                    addLabel="Add header"
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Modal>
  );
}
