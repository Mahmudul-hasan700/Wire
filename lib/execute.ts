import type { EnvVar, HistoryEntry, RequestDraft } from "./types";
import {
  runPreRequestScript,
  runTestScript,
  toEnvVarArray,
} from "./script-runner";
import { sendRequest } from "./send-request";

export interface ExecuteResult {
  entry: HistoryEntry;
  /** Environment variables after pre-request and test scripts applied their env.set()/unset() changes. */
  envVars: EnvVar[];
}

/**
 * One full request cycle: pre-request script → send → test script.
 * Scripts may chain requests by calling env.set() (e.g. save a token from a login response).
 */
export async function executeDraft(
  draft: RequestDraft,
  envVars: EnvVar[],
  signal?: AbortSignal,
): Promise<ExecuteResult> {
  let vars = envVars;

  const preRequestResult = draft.preRequestScript.trim()
    ? await runPreRequestScript({
        script: draft.preRequestScript,
        envVars: vars,
      })
    : undefined;
  if (preRequestResult && !preRequestResult.error) {
    vars = toEnvVarArray(
      vars,
      preRequestResult.envPatch,
      preRequestResult.envRemoved,
    );
  }

  const entry = await sendRequest({ ...draft, envVars: vars, signal });

  let testResult;
  if (draft.testScript.trim() && entry.status !== null) {
    testResult = await runTestScript({
      script: draft.testScript,
      envVars: vars,
      response: {
        status: entry.status,
        statusText: entry.statusText,
        ok: entry.ok,
        headers: entry.responseHeaders,
        body: entry.bodyEncoding === "base64" ? "" : entry.responseBody,
        durationMs: entry.durationMs,
      },
    });
    if (!testResult.error)
      vars = toEnvVarArray(vars, testResult.envPatch, testResult.envRemoved);
  }

  return {
    entry: { ...entry, testResult, preRequestResult, request: draft },
    envVars: vars,
  };
}
