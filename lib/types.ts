export type HttpMethod =
  "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS";

export const HTTP_METHODS: HttpMethod[] = [
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "HEAD",
  "OPTIONS",
];

export interface KeyValuePair {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
}

export type TabId =
  "params" | "headers" | "body" | "auth" | "scripts" | "settings";

export type AuthType = "none" | "bearer" | "basic" | "apiKey";

export interface AuthConfig {
  type: AuthType;
  token?: string;
  username?: string;
  password?: string;
  apiKeyName?: string;
  apiKeyValue?: string;
  apiKeyLocation?: "header" | "query";
}

export type BodyType = "none" | "json" | "text" | "form" | "graphql";

export interface RequestDraft {
  method: HttpMethod;
  url: string;
  params: KeyValuePair[];
  headers: KeyValuePair[];
  body: string;
  bodyType: BodyType;
  /** Rows for bodyType "form" (application/x-www-form-urlencoded). */
  formFields: KeyValuePair[];
  /** JSON text of GraphQL variables for bodyType "graphql" (the query lives in `body`). */
  graphqlVariables: string;
  auth: AuthConfig;
  preRequestScript: string;
  testScript: string;
  followRedirects: boolean;
  /** Skip TLS certificate verification. Only honoured by the proxy in local mode. */
  insecureTls: boolean;
}

export interface RequestTab {
  id: string;
  draft: RequestDraft;
  loadedRequestId: string | null;
}

export interface TabsState {
  tabs: RequestTab[];
  activeId: string;
}

export interface ResponseTiming {
  /** All values in milliseconds; null when not measured (e.g. IP-literal hosts have no DNS step). */
  total: number | null;
  dns: number | null;
  connect: number | null;
  tls: number | null;
  /** Time waiting for the first response byte after the request was fully sent. */
  ttfb: number | null;
  download: number | null;
}

export interface ScriptLogEntry {
  level: "log" | "error";
  message: string;
}

export interface ScriptTestResult {
  description: string;
  passed: boolean;
  error?: string;
}

export interface ScriptRunResult {
  logs: ScriptLogEntry[];
  tests: ScriptTestResult[];
  error?: string;
  /** Environment variable changes made via env.set() during the script, applied after the run. */
  envPatch?: Record<string, string>;
  /** Variable names removed via env.unset(). */
  envRemoved?: string[];
}

export interface HistoryEntry {
  id: string;
  method: HttpMethod;
  url: string;
  timestamp: number;
  status: number | null; // null = network error / no response
  statusText: string;
  ok: boolean;
  durationMs: number;
  sizeBytes: number;
  responseHeaders: Record<string, string>;
  responseBody: string;
  /** "base64" for binary payloads (images, PDFs, ...); "utf8" otherwise. */
  bodyEncoding?: "utf8" | "base64";
  contentType?: string;
  timing: ResponseTiming;
  redirects?: string[];
  errorMessage?: string;
  testResult?: ScriptRunResult;
  preRequestResult?: ScriptRunResult;
  /** Snapshot of the draft that produced this entry, so history can restore the whole request. */
  request?: RequestDraft;
  /** True when the stored body was cut down to keep history small. */
  bodyTruncated?: boolean;
}

export interface CollectionEntry extends RequestDraft {
  id: string;
  name: string;
  updatedAt: number;
}

export interface Collection {
  id: string;
  name: string;
  requestIds: string[];
}

export interface EnvVar {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
}

export interface Environment {
  id: string;
  name: string;
  vars: EnvVar[];
}

export interface MockRule {
  id: string;
  enabled: boolean;
  method: HttpMethod | "ANY";
  /** Path below /api/mock, e.g. "/users/:id". */
  path: string;
  status: number;
  headers: KeyValuePair[];
  body: string;
  delayMs: number;
}

export interface WireConfig {
  localMode: boolean;
  aiEnabled: boolean;
}
