"use client";

import {
  Trash2,
  Plus,
  Eye,
  EyeOff,
  GripVertical,
  CheckCircle2,
  XCircle,
  Terminal,
} from "lucide-react";
import { useState } from "react";
import type { Environment, HistoryEntry } from "@/lib/types";
import { genId } from "@/lib/utils";
import { useResizableWidth } from "@/hooks/use-resizable-width";

interface InspectorPanelProps {
  environment: Environment;
  onChangeEnvironment: (env: Environment) => void;
  latestResponse: HistoryEntry | null;
}

const TIMING_ROWS: {
  key: "dns" | "connect" | "tls" | "ttfb" | "download";
  label: string;
}[] = [
  { key: "dns", label: "DNS" },
  { key: "connect", label: "Connect" },
  { key: "tls", label: "TLS" },
  { key: "ttfb", label: "Waiting (TTFB)" },
  { key: "download", label: "Download" },
];

function TimingBreakdown({ timing }: { timing: HistoryEntry["timing"] }) {
  const total = timing.total ?? 0;
  return (
    <div className="space-y-2 rounded-md border border-border bg-surface-2 px-3 py-2.5 font-mono text-xs">
      <div className="flex items-baseline justify-between">
        <span className="text-fg-muted">Total</span>
        <span className="font-semibold text-fg">{total.toFixed(0)}ms</span>
      </div>
      {TIMING_ROWS.map(({ key, label }) => {
        const ms = timing[key];
        if (ms == null) return null;
        const pct = total > 0 ? Math.min(100, (ms / total) * 100) : 0;
        return (
          <div key={key}>
            <div className="flex items-baseline justify-between text-[11px]">
              <span className="text-fg-dim">{label}</span>
              <span className="text-fg-muted">
                {ms < 10 ? ms.toFixed(1) : ms.toFixed(0)}ms
              </span>
            </div>
            <div className="mt-0.5 h-1 rounded-full bg-surface-3">
              <div
                className="h-1 rounded-full bg-info"
                style={{ width: `${Math.max(pct, 2)}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function EnvVarRow({
  keyName,
  value,
  enabled,
  onUpdate,
  onRemove,
}: {
  keyName: string;
  value: string;
  enabled: boolean;
  onUpdate: (patch: {
    key?: string;
    value?: string;
    enabled?: boolean;
  }) => void;
  onRemove: () => void;
}) {
  const [reveal, setReveal] = useState(false);
  const looksSecret = /key|token|secret|pass/i.test(keyName);

  return (
    <div className="group flex items-center gap-1.5 rounded-sm px-1 py-1 hover:bg-surface-2/60">
      <input
        type="checkbox"
        checked={enabled}
        onChange={(e) => onUpdate({ enabled: e.target.checked })}
        className="h-3 w-3 shrink-0 accent-success"
        aria-label={`Enable ${keyName}`}
      />
      <input
        type="text"
        value={keyName}
        onChange={(e) => onUpdate({ key: e.target.value })}
        placeholder="key"
        className={`w-[38%] min-w-0 rounded-sm bg-transparent px-1 py-0.5 font-mono text-[11px] text-json-key placeholder:text-fg-dim focus:bg-surface-2 focus:outline-none ${
          !enabled ? "opacity-50" : ""
        }`}
      />
      <input
        type={looksSecret && !reveal ? "password" : "text"}
        value={value}
        onChange={(e) => onUpdate({ value: e.target.value })}
        placeholder="value"
        className={`min-w-0 flex-1 rounded-sm bg-transparent px-1 py-0.5 font-mono text-[11px] text-fg-muted placeholder:text-fg-dim focus:bg-surface-2 focus:text-fg focus:outline-none ${
          !enabled ? "opacity-50" : ""
        }`}
      />
      {looksSecret && (
        <button
          type="button"
          onClick={() => setReveal((r) => !r)}
          aria-label={reveal ? "Hide value" : "Reveal value"}
          className="shrink-0 text-fg-dim opacity-0 group-hover:opacity-100 hover:text-fg-muted"
        >
          {reveal ? (
            <EyeOff className="h-3 w-3" />
          ) : (
            <Eye className="h-3 w-3" />
          )}
        </button>
      )}
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${keyName}`}
        className="shrink-0 text-fg-dim opacity-0 group-hover:opacity-100 hover:text-error"
      >
        <Trash2 className="h-3 w-3" />
      </button>
    </div>
  );
}

export function InspectorPanel({
  environment,
  onChangeEnvironment,
  latestResponse,
}: InspectorPanelProps) {
  function updateVar(
    id: string,
    patch: { key?: string; value?: string; enabled?: boolean },
  ) {
    onChangeEnvironment({
      ...environment,
      vars: environment.vars.map((v) => (v.id === id ? { ...v, ...patch } : v)),
    });
  }

  function removeVar(id: string) {
    onChangeEnvironment({
      ...environment,
      vars: environment.vars.filter((v) => v.id !== id),
    });
  }

  function addVar() {
    onChangeEnvironment({
      ...environment,
      vars: [
        ...environment.vars,
        { id: genId(), key: "", value: "", enabled: true },
      ],
    });
  }

  const { width, resizing, startResizing, resetWidth } = useResizableWidth({
    storageKey: "wire:inspector-width",
    defaultWidth: 288,
    minWidth: 240,
    maxWidth: 480,
  });

  const testResult = latestResponse?.testResult;
  const passCount = testResult?.tests.filter((t) => t.passed).length ?? 0;
  const totalCount = testResult?.tests.length ?? 0;

  return (
    <aside
      style={{ width }}
      className={`relative hidden shrink-0 overflow-y-auto border-l border-border bg-surface-1 xl:block ${
        resizing ? "" : "transition-[width] duration-150"
      }`}
    >
      <div
        onPointerDown={startResizing}
        onDoubleClick={resetWidth}
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize inspector panel"
        title="Drag to resize · double-click to reset"
        className={`group absolute inset-y-0 left-0 z-10 flex w-2 -translate-x-1/2 cursor-col-resize touch-none items-center justify-center ${
          resizing ? "bg-info/10" : ""
        }`}
      >
        <span
          className={`flex h-10 w-3.5 items-center justify-center rounded-sm border border-border-strong bg-surface-2 opacity-0 group-hover:opacity-100 ${
            resizing ? "opacity-100 border-info" : ""
          }`}
        >
          <GripVertical className="h-3 w-3 text-fg-dim" />
        </span>
      </div>

      <div className="space-y-6 p-4">
        <section>
          <h2 className="mb-2 font-mono text-[11px] font-medium uppercase tracking-wider text-fg-dim">
            Environment · {environment.name}
          </h2>
          {environment.vars.length === 0 && (
            <p className="mb-2 font-mono text-[11px] text-fg-dim">
              No variables yet. Use {"{{"}
              <span className="text-json-key">key</span>
              {"}}"} in the URL, headers, params, or body to interpolate values
              from here.
            </p>
          )}
          <div className="space-y-0.5">
            {environment.vars.map((v) => (
              <EnvVarRow
                key={v.id}
                keyName={v.key}
                value={v.value}
                enabled={v.enabled}
                onUpdate={(patch) => updateVar(v.id, patch)}
                onRemove={() => removeVar(v.id)}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={addVar}
            className="mt-2 flex items-center gap-1.5 rounded-sm px-1 py-1 font-mono text-[11px] text-fg-muted hover:text-success"
          >
            <Plus className="h-3 w-3" />
            Add variable
          </button>
          <p className="mt-2 px-1 font-mono text-[10px] leading-relaxed text-fg-dim">
            Built-in:{" "}
            {
              "{{$uuid}} {{$timestamp}} {{$isoTimestamp}} {{$randomInt}} {{$randomString}} {{$randomEmail}}"
            }
          </p>
        </section>

        <section>
          <h2 className="mb-3 font-mono text-[11px] font-medium uppercase tracking-wider text-fg-dim">
            Timing
          </h2>
          {latestResponse?.timing.total != null ? (
            <TimingBreakdown timing={latestResponse.timing} />
          ) : (
            <p className="font-mono text-xs text-fg-dim">
              Send a request to see timing.
            </p>
          )}
        </section>

        {latestResponse?.preRequestResult &&
          (latestResponse.preRequestResult.error ||
            latestResponse.preRequestResult.logs.length > 0) && (
            <section>
              <h2 className="mb-3 font-mono text-[11px] font-medium uppercase tracking-wider text-fg-dim">
                Pre-request script
              </h2>
              <div className="space-y-1">
                {latestResponse.preRequestResult.error && (
                  <p className="rounded-md border border-error/40 bg-error-dim px-2.5 py-2 font-mono text-[11px] text-error">
                    {latestResponse.preRequestResult.error}
                  </p>
                )}
                {latestResponse.preRequestResult.logs.map((l, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-1.5 font-mono text-[11px]"
                  >
                    <Terminal className="mt-0.5 h-3 w-3 shrink-0 text-fg-dim" />
                    <span
                      className={
                        l.level === "error" ? "text-error" : "text-fg-dim"
                      }
                    >
                      {l.message}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

        <section>
          <h2 className="mb-3 flex items-center justify-between font-mono text-[11px] font-medium uppercase tracking-wider text-fg-dim">
            <span>Test results</span>
            {totalCount > 0 && (
              <span
                className={
                  passCount === totalCount ? "text-success" : "text-error"
                }
              >
                {passCount}/{totalCount}
              </span>
            )}
          </h2>
          {!testResult ? (
            <p className="font-mono text-xs text-fg-dim">
              Write a test script and send a request to see results here.
            </p>
          ) : (
            <div className="space-y-2">
              {testResult.error && (
                <p className="rounded-md border border-error/40 bg-error-dim px-2.5 py-2 font-mono text-[11px] text-error">
                  {testResult.error}
                </p>
              )}
              {testResult.tests.map((t, i) => (
                <div
                  key={i}
                  className="flex items-start gap-1.5 font-mono text-[11px]"
                >
                  {t.passed ? (
                    <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-success" />
                  ) : (
                    <XCircle className="mt-0.5 h-3 w-3 shrink-0 text-error" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className={t.passed ? "text-fg-muted" : "text-fg"}>
                      {t.description}
                    </p>
                    {!t.passed && t.error && (
                      <p className="text-error/80">{t.error}</p>
                    )}
                  </div>
                </div>
              ))}
              {testResult.logs.length > 0 && (
                <div className="mt-2 space-y-1 border-t border-border pt-2">
                  {testResult.logs.map((l, i) => (
                    <div
                      key={i}
                      className="flex items-start gap-1.5 font-mono text-[11px]"
                    >
                      <Terminal className="mt-0.5 h-3 w-3 shrink-0 text-fg-dim" />
                      <span
                        className={
                          l.level === "error" ? "text-error" : "text-fg-dim"
                        }
                      >
                        {l.message}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </aside>
  );
}
