import type { EnvVar, HistoryEntry, ScriptRunResult } from "./types";

interface RunPreRequestParams {
  script: string;
  envVars: EnvVar[];
}

interface RunTestParams {
  script: string;
  envVars: EnvVar[];
  response: {
    status: number | null;
    statusText: string;
    ok: boolean;
    headers: Record<string, string>;
    body: string;
    durationMs: number;
  };
}

export const SCRIPT_TIMEOUT_MS = 3000;

function envSnapshot(envVars: EnvVar[]): Record<string, string> {
  const snap: Record<string, string> = {};
  envVars.forEach((v) => {
    if (v.enabled) snap[v.key] = v.value;
  });
  return snap;
}

/**
 * Runs the script in a dedicated Web Worker (public/script-worker.js):
 * no DOM, no localStorage, network blocked by CSP, and the worker is
 * terminated if it exceeds the timeout — so `while(true){}` can't freeze the UI.
 */
function runInWorker(
  payload: Record<string, unknown>,
): Promise<ScriptRunResult> {
  if (typeof Worker === "undefined") {
    return Promise.resolve({
      logs: [],
      tests: [],
      error: "Scripts need Web Worker support, which this browser lacks.",
    });
  }
  return new Promise((resolve) => {
    let worker: Worker;
    try {
      worker = new Worker("/script-worker.js");
    } catch (err) {
      resolve({
        logs: [],
        tests: [],
        error:
          err instanceof Error
            ? err.message
            : "Could not start the script worker.",
      });
      return;
    }
    const finish = (result: ScriptRunResult) => {
      clearTimeout(timer);
      worker.terminate();
      resolve(result);
    };
    const timer = setTimeout(
      () =>
        finish({
          logs: [],
          tests: [],
          error: `Script timed out after ${SCRIPT_TIMEOUT_MS / 1000}s (infinite loop?).`,
        }),
      SCRIPT_TIMEOUT_MS,
    );
    worker.onmessage = (e: MessageEvent<{ result: ScriptRunResult }>) =>
      finish(e.data.result);
    worker.onerror = (e) =>
      finish({
        logs: [],
        tests: [],
        error: e.message || "The script worker failed.",
      });
    worker.postMessage(payload);
  });
}

export async function runPreRequestScript({
  script,
  envVars,
}: RunPreRequestParams): Promise<ScriptRunResult> {
  if (!script.trim()) return { logs: [], tests: [] };
  return runInWorker({ kind: "pre", script, env: envSnapshot(envVars) });
}

export async function runTestScript({
  script,
  envVars,
  response,
}: RunTestParams): Promise<ScriptRunResult> {
  if (!script.trim()) return { logs: [], tests: [] };
  return runInWorker({
    kind: "test",
    script,
    env: envSnapshot(envVars),
    response,
  });
}

export function toEnvVarArray(
  envVars: EnvVar[],
  patch: Record<string, string> | undefined,
  removed: string[] = [],
): EnvVar[] {
  const hasPatch = patch && Object.keys(patch).length > 0;
  if (!hasPatch && removed.length === 0) return envVars;
  let next = envVars.filter((v) => !removed.includes(v.key));
  for (const [key, value] of Object.entries(patch ?? {})) {
    const idx = next.findIndex((v) => v.key === key);
    if (idx >= 0) next[idx] = { ...next[idx], value, enabled: true };
    else
      next = [
        ...next,
        { id: `${key}-${Date.now().toString(36)}`, key, value, enabled: true },
      ];
  }
  return next;
}

export type { HistoryEntry };
