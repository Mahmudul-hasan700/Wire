"use client";

import { useRef, useState } from "react";
import { CheckCircle2, Loader2, Play, Square, XCircle } from "lucide-react";
import type {
  Collection,
  CollectionEntry,
  EnvVar,
  HistoryEntry,
} from "@/lib/types";
import { executeDraft } from "@/lib/execute";
import { formatMs, methodClasses } from "@/lib/utils";
import { Modal, btnGhost, btnPrimary, inputCls } from "./modal";

interface Props {
  open: boolean;
  collections: Collection[];
  entries: CollectionEntry[];
  envVars: EnvVar[];
  onEnvVars: (vars: EnvVar[]) => void;
  onClose: () => void;
}

interface Row {
  entry: CollectionEntry;
  state: "pending" | "running" | "pass" | "fail";
  result?: HistoryEntry;
  note?: string;
}

function evaluate(r: HistoryEntry): { pass: boolean; note?: string } {
  if (r.status === null)
    return { pass: false, note: r.errorMessage ?? "Request failed" };
  if (r.preRequestResult?.error)
    return { pass: false, note: `Pre-request: ${r.preRequestResult.error}` };
  if (r.testResult) {
    if (r.testResult.error)
      return { pass: false, note: `Tests: ${r.testResult.error}` };
    const failed = r.testResult.tests.filter((t) => !t.passed);
    if (failed.length)
      return {
        pass: false,
        note: failed
          .map((t) => `${t.description}${t.error ? ` — ${t.error}` : ""}`)
          .join("; "),
      };
    return { pass: true };
  }
  return r.ok
    ? { pass: true }
    : { pass: false, note: `HTTP ${r.status} ${r.statusText}` };
}

export function RunnerDialog({
  open,
  collections,
  entries,
  envVars,
  onEnvVars,
  onClose,
}: Props) {
  const [collectionId, setCollectionId] = useState("");
  const [stopOnFail, setStopOnFail] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [running, setRunning] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const selected = collections.find(
    (c) => c.id === (collectionId || collections[0]?.id),
  );

  async function run() {
    if (!selected) return;
    const list = selected.requestIds
      .map((id) => entries.find((e) => e.id === id))
      .filter((e): e is CollectionEntry => !!e);
    setRows(list.map((entry) => ({ entry, state: "pending" })));
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    let vars = envVars;
    for (let i = 0; i < list.length; i++) {
      if (controller.signal.aborted) break;
      setRows((r) =>
        r.map((row, k) => (k === i ? { ...row, state: "running" } : row)),
      );
      const { entry, envVars: next } = await executeDraft(
        list[i],
        vars,
        controller.signal,
      );
      vars = next;
      const verdict = evaluate(entry);
      if (controller.signal.aborted) break;
      setRows((r) =>
        r.map((row, k) =>
          k === i
            ? {
                ...row,
                state: verdict.pass ? "pass" : "fail",
                result: entry,
                note: verdict.note,
              }
            : row,
        ),
      );
      if (!verdict.pass && stopOnFail) break;
    }
    if (vars !== envVars) onEnvVars(vars);
    setRunning(false);
    abortRef.current = null;
  }

  const done = rows.filter((r) => r.state === "pass" || r.state === "fail");
  const passed = rows.filter((r) => r.state === "pass").length;
  const failed = rows.filter((r) => r.state === "fail").length;

  return (
    <Modal
      open={open}
      onClose={() => {
        abortRef.current?.abort();
        onClose();
      }}
      wide
      title="Collection runner"
      footer={
        <button type="button" onClick={onClose} className={btnGhost}>
          Close
        </button>
      }
    >
      {collections.length === 0 ? (
        <p className="rounded-md border border-dashed border-border py-8 text-center font-mono text-xs text-fg-dim">
          Save some requests into a collection first.
        </p>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={selected?.id ?? ""}
              onChange={(e) => setCollectionId(e.target.value)}
              disabled={running}
              className={`${inputCls} max-w-xs`}
              aria-label="Collection"
            >
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.requestIds.length})
                </option>
              ))}
            </select>
            <label className="flex items-center gap-1.5 font-mono text-xs text-fg-muted">
              <input
                type="checkbox"
                checked={stopOnFail}
                onChange={(e) => setStopOnFail(e.target.checked)}
                disabled={running}
                className="accent-success"
              />
              Stop on first failure
            </label>
            {running ? (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className={btnPrimary}
              >
                <Square className="h-3.5 w-3.5" />
                Stop
              </button>
            ) : (
              <button type="button" onClick={run} className={btnPrimary}>
                <Play className="h-3.5 w-3.5" />
                Run
              </button>
            )}
          </div>
          <p className="font-mono text-[11px] text-fg-dim">
            Requests run in order using the active environment. env.set() in
            scripts carries values (like tokens) to later requests and is kept
            in the environment afterwards.
          </p>

          {rows.length > 0 && (
            <>
              <div className="flex gap-4 font-mono text-xs">
                <span className="text-success">{passed} passed</span>
                <span className={failed ? "text-error" : "text-fg-dim"}>
                  {failed} failed
                </span>
                <span className="text-fg-dim">
                  {done.length}/{rows.length} run
                </span>
              </div>
              <div className="divide-y divide-border rounded-md border border-border">
                {rows.map((row, i) => (
                  <div
                    key={row.entry.id + i}
                    className="flex items-start gap-2.5 px-3 py-2"
                  >
                    <span className="mt-0.5 shrink-0">
                      {row.state === "pass" && (
                        <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                      )}
                      {row.state === "fail" && (
                        <XCircle className="h-3.5 w-3.5 text-error" />
                      )}
                      {row.state === "running" && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-info" />
                      )}
                      {row.state === "pending" && (
                        <span className="block h-3.5 w-3.5 rounded-full border border-border" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1 font-mono text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded border px-1 text-[9px] font-bold ${methodClasses[row.entry.method]}`}
                        >
                          {row.entry.method}
                        </span>
                        <span className="truncate text-fg">
                          {row.entry.name}
                        </span>
                        {row.result && (
                          <span className="text-fg-dim">
                            {row.result.status ?? "—"} ·{" "}
                            {formatMs(row.result.durationMs)}
                            {row.result.testResult &&
                              ` · ${row.result.testResult.tests.filter((t) => t.passed).length}/${row.result.testResult.tests.length} tests`}
                          </span>
                        )}
                      </div>
                      {row.note && (
                        <p className="mt-0.5 break-words text-error/90">
                          {row.note}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
