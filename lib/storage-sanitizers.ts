import type {
  AuthConfig,
  BodyType,
  Collection,
  CollectionEntry,
  Environment,
  EnvVar,
  HistoryEntry,
  HttpMethod,
  KeyValuePair,
  MockRule,
  RequestDraft,
  ResponseTiming,
  ScriptRunResult,
  TabsState,
} from "./types";
import { genId } from "./utils";

const VALID_METHODS = new Set<HttpMethod>([
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "HEAD",
  "OPTIONS",
]);
const VALID_BODY_TYPES = new Set(["json", "text", "none", "form", "graphql"]);
const VALID_AUTH_TYPES = new Set(["none", "bearer", "basic", "apiKey"]);

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

function str(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}

function num(v: unknown, fallback = 0): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

function bool(v: unknown, fallback = false): boolean {
  return typeof v === "boolean" ? v : fallback;
}

function method(v: unknown): HttpMethod {
  return typeof v === "string" && VALID_METHODS.has(v as HttpMethod)
    ? (v as HttpMethod)
    : "GET";
}

function bodyType(v: unknown): BodyType {
  return typeof v === "string" && VALID_BODY_TYPES.has(v)
    ? (v as BodyType)
    : "none";
}

function sanitizeKeyValuePair(v: unknown): KeyValuePair {
  const r = isRecord(v) ? v : {};
  return {
    id: str(r.id) || genId(),
    key: str(r.key),
    value: str(r.value),
    enabled: bool(r.enabled, true),
  };
}

function sanitizeKeyValueArray(v: unknown): KeyValuePair[] {
  return Array.isArray(v) ? v.map(sanitizeKeyValuePair) : [];
}

function sanitizeAuth(v: unknown): AuthConfig {
  const r = isRecord(v) ? v : {};
  const type =
    typeof r.type === "string" && VALID_AUTH_TYPES.has(r.type)
      ? (r.type as AuthConfig["type"])
      : "none";
  return {
    type,
    token: typeof r.token === "string" ? r.token : undefined,
    username: typeof r.username === "string" ? r.username : undefined,
    password: typeof r.password === "string" ? r.password : undefined,
    apiKeyName: typeof r.apiKeyName === "string" ? r.apiKeyName : undefined,
    apiKeyValue: typeof r.apiKeyValue === "string" ? r.apiKeyValue : undefined,
    apiKeyLocation: r.apiKeyLocation === "query" ? "query" : "header",
  };
}

function sanitizeTiming(v: unknown): ResponseTiming {
  const empty: ResponseTiming = {
    total: null,
    dns: null,
    connect: null,
    tls: null,
    ttfb: null,
    download: null,
  };
  if (!isRecord(v)) return empty;
  const n = (x: unknown) =>
    typeof x === "number" && Number.isFinite(x) ? x : null;
  // Legacy shape: { total: { label, ms } }
  if (isRecord(v.total)) return { ...empty, total: n(v.total.ms) };
  return {
    total: n(v.total),
    dns: n(v.dns),
    connect: n(v.connect),
    tls: n(v.tls),
    ttfb: n(v.ttfb),
    download: n(v.download),
  };
}

function sanitizeScriptResult(v: unknown): ScriptRunResult | undefined {
  if (!isRecord(v)) return undefined;
  return {
    logs: Array.isArray(v.logs)
      ? v.logs
          .filter(isRecord)
          .map((l) => ({
            level: l.level === "error" ? ("error" as const) : ("log" as const),
            message: str(l.message),
          }))
      : [],
    tests: Array.isArray(v.tests)
      ? v.tests.filter(isRecord).map((t) => ({
          description: str(t.description),
          passed: bool(t.passed),
          error: typeof t.error === "string" ? t.error : undefined,
        }))
      : [],
    error: typeof v.error === "string" ? v.error : undefined,
  };
}

export function sanitizeHistory(value: unknown): HistoryEntry[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).map((r): HistoryEntry => ({
    id: str(r.id) || genId(),
    method: method(r.method),
    url: str(r.url),
    timestamp: num(r.timestamp, Date.now()),
    status: typeof r.status === "number" ? r.status : null,
    statusText: str(r.statusText),
    ok: bool(r.ok),
    durationMs: num(r.durationMs),
    sizeBytes: num(r.sizeBytes),
    responseHeaders: isRecord(r.responseHeaders)
      ? Object.fromEntries(
          Object.entries(r.responseHeaders).filter(
            (e): e is [string, string] => typeof e[1] === "string",
          ),
        )
      : {},
    responseBody: str(r.responseBody),
    bodyEncoding: r.bodyEncoding === "base64" ? "base64" : "utf8",
    contentType: typeof r.contentType === "string" ? r.contentType : undefined,
    timing: sanitizeTiming(r.timing),
    redirects: Array.isArray(r.redirects)
      ? r.redirects.filter((x): x is string => typeof x === "string")
      : undefined,
    errorMessage:
      typeof r.errorMessage === "string" ? r.errorMessage : undefined,
    testResult: sanitizeScriptResult(r.testResult),
    preRequestResult: sanitizeScriptResult(r.preRequestResult),
    request: isRecord(r.request) ? sanitizeDraft(r.request) : undefined,
    bodyTruncated: r.bodyTruncated === true ? true : undefined,
  }));
}

export function sanitizeCollectionEntries(value: unknown): CollectionEntry[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).map((r): CollectionEntry => ({
    ...sanitizeDraft(r),
    id: str(r.id) || genId(),
    name: str(r.name, "Untitled request"),
    updatedAt: num(r.updatedAt, Date.now()),
  }));
}

/**
 * The defensive check that closes the original bug: any collection loaded
 * from storage is guaranteed to have `requestIds: string[]`, even if it was
 * saved before that field existed or got corrupted some other way.
 */
export function sanitizeCollections(value: unknown): Collection[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).map((r): Collection => ({
    id: str(r.id) || genId(),
    name: str(r.name, "Untitled collection"),
    requestIds: Array.isArray(r.requestIds)
      ? r.requestIds.filter((x): x is string => typeof x === "string")
      : [],
  }));
}

function sanitizeEnvVar(v: unknown): EnvVar {
  const r = isRecord(v) ? v : {};
  return {
    id: str(r.id) || genId(),
    key: str(r.key),
    value: str(r.value),
    enabled: bool(r.enabled, true),
  };
}

export function sanitizeEnvironments(value: unknown): Environment[] {
  if (!Array.isArray(value) || value.length === 0) {
    return [{ id: "env-default", name: "Default", vars: [] }];
  }
  return value.filter(isRecord).map((r): Environment => ({
    id: str(r.id) || genId(),
    name: str(r.name, "Untitled"),
    vars: Array.isArray(r.vars) ? r.vars.map(sanitizeEnvVar) : [],
  }));
}

export function sanitizeActiveEnvironmentId(value: unknown): string {
  return typeof value === "string" ? value : "env-default";
}

export function emptyDraft(): RequestDraft {
  return sanitizeDraft({});
}

export function sanitizeDraft(value: unknown): RequestDraft {
  const r = isRecord(value) ? value : {};
  return {
    method: method(r.method),
    url: str(r.url),
    params: sanitizeKeyValueArray(r.params),
    headers: sanitizeKeyValueArray(r.headers),
    body: str(r.body),
    bodyType: bodyType(r.bodyType),
    formFields: sanitizeKeyValueArray(r.formFields),
    graphqlVariables: str(r.graphqlVariables),
    auth: sanitizeAuth(r.auth),
    preRequestScript: str(r.preRequestScript),
    testScript: str(r.testScript),
    followRedirects: bool(r.followRedirects, true),
    insecureTls: bool(r.insecureTls, false),
  };
}

/**
 * Accepts the current tabs shape, or the legacy single-draft shape (an object
 * with `method`/`url`), and always returns at least one tab.
 */
export function sanitizeTabsState(value: unknown): TabsState {
  const r = isRecord(value) ? value : {};
  let tabs: TabsState["tabs"] = [];
  if (Array.isArray(r.tabs)) {
    tabs = r.tabs.filter(isRecord).map((t) => ({
      id: str(t.id) || genId(),
      draft: sanitizeDraft(t.draft),
      loadedRequestId:
        typeof t.loadedRequestId === "string" ? t.loadedRequestId : null,
    }));
  } else if ("method" in r || "url" in r) {
    tabs = [{ id: genId(), draft: sanitizeDraft(r), loadedRequestId: null }];
  }
  if (tabs.length === 0)
    tabs = [{ id: genId(), draft: emptyDraft(), loadedRequestId: null }];
  const activeId =
    typeof r.activeId === "string" && tabs.some((t) => t.id === r.activeId)
      ? r.activeId
      : tabs[0].id;
  return { tabs, activeId };
}

export function sanitizeMocks(value: unknown): MockRule[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).map((r): MockRule => ({
    id: str(r.id) || genId(),
    enabled: bool(r.enabled, true),
    method: r.method === "ANY" ? "ANY" : method(r.method),
    path: str(r.path, "/"),
    status: Math.min(599, Math.max(100, Math.round(num(r.status, 200)))),
    headers: sanitizeKeyValueArray(r.headers),
    body: str(r.body),
    delayMs: Math.min(10000, Math.max(0, num(r.delayMs, 0))),
  }));
}
