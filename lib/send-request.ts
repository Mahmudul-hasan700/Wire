import type {
  AuthConfig,
  HistoryEntry,
  HttpMethod,
  KeyValuePair,
  RequestDraft,
  ResponseTiming,
} from "./types";
import { genId, interpolateEnvVars } from "./utils";

type EnvVarLike = { key: string; value: string; enabled: boolean };

export function buildUrl(rawUrl: string, params: KeyValuePair[]): string {
  const enabled = params.filter((p) => p.enabled && p.key.trim() !== "");
  if (enabled.length === 0) return rawUrl;
  try {
    const url = new URL(rawUrl);
    // append (not set) so repeated keys like ?tag=a&tag=b survive.
    enabled.forEach((p) => url.searchParams.append(p.key, p.value));
    return url.toString();
  } catch {
    const sep = rawUrl.includes("?") ? "&" : "?";
    const qs = enabled
      .map((p) => `${encodeURIComponent(p.key)}=${encodeURIComponent(p.value)}`)
      .join("&");
    return `${rawUrl}${sep}${qs}`;
  }
}

function buildHeaders(
  headers: KeyValuePair[],
  auth: AuthConfig,
): Record<string, string> {
  const h: Record<string, string> = {};
  headers
    .filter((x) => x.enabled && x.key.trim() !== "")
    .forEach((x) => {
      h[x.key] = x.value;
    });

  if (auth.type === "bearer" && auth.token) {
    h["Authorization"] = `Bearer ${auth.token}`;
  } else if (auth.type === "basic" && (auth.username || auth.password)) {
    const bytes = new TextEncoder().encode(
      `${auth.username ?? ""}:${auth.password ?? ""}`,
    );
    let bin = "";
    bytes.forEach((b) => (bin += String.fromCharCode(b)));
    h["Authorization"] = `Basic ${btoa(bin)}`;
  } else if (
    auth.type === "apiKey" &&
    auth.apiKeyName &&
    auth.apiKeyLocation === "header"
  ) {
    h[auth.apiKeyName] = auth.apiKeyValue ?? "";
  }
  return h;
}

export function emptyTiming(total: number | null = null): ResponseTiming {
  return {
    total,
    dns: null,
    connect: null,
    tls: null,
    ttfb: null,
    download: null,
  };
}

export interface BuiltRequest {
  method: HttpMethod;
  /** Final URL including params (and api-key-in-query). */
  url: string;
  /** URL without the api-key query param — safe to display/store. */
  displayUrl: string;
  headers: Record<string, string>;
  body: string | null;
  error?: string;
}

/** Resolves variables and turns a draft into the concrete pieces that get sent. Shared by send and code generation. */
export function buildRequest(
  draft: RequestDraft,
  envVars: EnvVarLike[] = [],
): BuiltRequest {
  const sub = (s: string) => interpolateEnvVars(s, envVars);
  const auth: AuthConfig = {
    ...draft.auth,
    token: draft.auth.token ? sub(draft.auth.token) : draft.auth.token,
    username: draft.auth.username
      ? sub(draft.auth.username)
      : draft.auth.username,
    password: draft.auth.password
      ? sub(draft.auth.password)
      : draft.auth.password,
    apiKeyName: draft.auth.apiKeyName
      ? sub(draft.auth.apiKeyName)
      : draft.auth.apiKeyName,
    apiKeyValue: draft.auth.apiKeyValue
      ? sub(draft.auth.apiKeyValue)
      : draft.auth.apiKeyValue,
  };
  const params = draft.params.map((p) => ({
    ...p,
    key: sub(p.key),
    value: sub(p.value),
  }));
  const headerRows = draft.headers.map((h) => ({
    ...h,
    key: sub(h.key),
    value: sub(h.value),
  }));

  const displayUrl = buildUrl(sub(draft.url), params);
  let url = displayUrl;
  if (
    auth.type === "apiKey" &&
    auth.apiKeyName &&
    auth.apiKeyLocation === "query"
  ) {
    try {
      const u = new URL(displayUrl);
      u.searchParams.set(auth.apiKeyName, auth.apiKeyValue ?? "");
      url = u.toString();
    } catch {
      /* leave as-is */
    }
  }

  const headers = buildHeaders(headerRows, auth);
  const hasHeader = (name: string) =>
    Object.keys(headers).some((k) => k.toLowerCase() === name);
  const canHaveBody = draft.method !== "GET" && draft.method !== "HEAD";
  let body: string | null = null;
  let error: string | undefined;

  if (canHaveBody) {
    if (draft.bodyType === "json" || draft.bodyType === "text") {
      const text = sub(draft.body);
      if (text.trim() !== "") {
        body = text;
        if (!hasHeader("content-type"))
          headers["content-type"] =
            draft.bodyType === "json"
              ? "application/json"
              : "text/plain; charset=utf-8";
      }
    } else if (draft.bodyType === "form") {
      const rows = draft.formFields.filter(
        (f) => f.enabled && f.key.trim() !== "",
      );
      if (rows.length > 0) {
        const usp = new URLSearchParams();
        rows.forEach((f) => usp.append(sub(f.key), sub(f.value)));
        body = usp.toString();
        if (!hasHeader("content-type"))
          headers["content-type"] = "application/x-www-form-urlencoded";
      }
    } else if (draft.bodyType === "graphql") {
      const query = sub(draft.body);
      if (query.trim() !== "") {
        let variables: unknown;
        const rawVars = sub(draft.graphqlVariables).trim();
        if (rawVars) {
          try {
            variables = JSON.parse(rawVars);
          } catch {
            error = "GraphQL variables must be valid JSON.";
          }
        }
        body = JSON.stringify(
          variables === undefined ? { query } : { query, variables },
        );
        if (!hasHeader("content-type"))
          headers["content-type"] = "application/json";
      }
    }
  }

  return { method: draft.method, url, displayUrl, headers, body, error };
}

export interface SendRequestParams extends RequestDraft {
  envVars?: EnvVarLike[];
  /** Optional external abort signal so callers (e.g. a "Cancel" button) can stop an in-flight request. */
  signal?: AbortSignal;
}

interface ProxyResponse {
  status: number | null;
  statusText: string;
  ok: boolean;
  headers: Record<string, string>;
  body: string;
  bodyEncoding?: "utf8" | "base64";
  contentType?: string;
  sizeBytes: number;
  durationMs: number;
  truncated: boolean;
  finalUrl?: string;
  redirects?: string[];
  timing?: ResponseTiming;
  error?: string;
}

function errorEntry(
  method: HttpMethod,
  url: string,
  t0: number,
  statusText: string,
  message: string,
  durationMs = 0,
): HistoryEntry {
  return {
    id: genId(),
    method,
    url,
    timestamp: t0,
    status: null,
    statusText,
    ok: false,
    durationMs,
    sizeBytes: 0,
    responseHeaders: {},
    responseBody: "",
    timing: emptyTiming(durationMs || null),
    errorMessage: message,
  };
}

export async function sendRequest(
  req: SendRequestParams,
): Promise<HistoryEntry> {
  const built = buildRequest(req, req.envVars ?? []);
  const t0 = Date.now();

  // Validate before we even ask the proxy — gives a fast, clear error for typos.
  try {
    const parsed = new URL(built.url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:")
      throw new Error("bad protocol");
  } catch {
    return errorEntry(
      req.method,
      built.displayUrl,
      t0,
      "Invalid URL",
      "Enter a valid absolute URL, e.g. https://api.example.com/v1/resource",
    );
  }
  if (built.error)
    return errorEntry(
      req.method,
      built.displayUrl,
      t0,
      "Invalid body",
      built.error,
    );

  const clientStart = performance.now();
  try {
    const proxyRes = await fetch("/api/proxy", {
      method: "POST",
      headers: { "content-type": "application/json", "x-wire-client": "1" },
      body: JSON.stringify({
        method: built.method,
        url: built.url,
        headers: built.headers,
        body: built.body,
        options: {
          followRedirects: req.followRedirects,
          insecureTls: req.insecureTls,
        },
      }),
      signal: req.signal,
    });

    const clientDurationMs = performance.now() - clientStart;

    let data: ProxyResponse;
    try {
      data = await proxyRes.json();
    } catch {
      throw new Error(
        `Proxy returned an unreadable response (HTTP ${proxyRes.status}).`,
      );
    }

    if (data.error && (data.status === null || data.status === undefined)) {
      return errorEntry(
        req.method,
        built.displayUrl,
        t0,
        data.statusText || (proxyRes.ok ? "Network Error" : "Request Error"),
        data.error,
        data.durationMs || clientDurationMs,
      );
    }

    return {
      id: genId(),
      method: req.method,
      url: built.displayUrl,
      timestamp: t0,
      status: data.status,
      statusText: data.statusText,
      ok: data.ok,
      durationMs: data.durationMs,
      sizeBytes: data.sizeBytes,
      responseHeaders: data.headers,
      responseBody: data.body,
      bodyEncoding: data.bodyEncoding ?? "utf8",
      contentType: data.contentType,
      timing: data.timing ?? emptyTiming(data.durationMs),
      redirects:
        data.redirects && data.redirects.length > 0
          ? data.redirects
          : undefined,
      errorMessage: data.truncated
        ? "Response was truncated because it exceeded the size limit."
        : undefined,
    };
  } catch (err) {
    const clientDurationMs = performance.now() - clientStart;
    const isAbort = err instanceof Error && err.name === "AbortError";
    const message = isAbort
      ? "Request cancelled."
      : err instanceof Error
        ? err.message
        : "Request failed — check your connection and try again.";
    return errorEntry(
      req.method,
      built.displayUrl,
      t0,
      isAbort ? "Cancelled" : "Network Error",
      message,
      clientDurationMs,
    );
  }
}
