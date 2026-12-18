import { NextRequest, NextResponse } from "next/server";
import { guardClient, isLocalMode } from "@/lib/server/local-mode";
import {
  BlockedHostError,
  resolveAnyAddresses,
  resolvePublicAddresses,
} from "@/lib/server/ip-guard";
import { performProxyRequest } from "@/lib/server/proxy-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEFAULT_TIMEOUT_MS = 30_000;
const MAX_TIMEOUT_MS = 120_000;
const ALLOWED_METHODS = new Set([
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "HEAD",
  "OPTIONS",
]);

// Headers we never forward from the client's request — hop-by-hop, or would
// let the browser impersonate/confuse the proxy itself.
const STRIPPED_REQUEST_HEADERS = new Set([
  "host",
  "connection",
  "content-length",
  "origin",
  "referer",
  "x-forwarded-for",
  "x-forwarded-host",
  "x-forwarded-proto",
  "x-wire-client",
]);

// Response headers that no longer describe the (already decoded) body we return.
const STRIPPED_RESPONSE_HEADERS = new Set([
  "content-encoding",
  "content-length",
  "transfer-encoding",
  "connection",
]);

interface ProxyRequestBody {
  method: string;
  url: string;
  headers?: Record<string, string>;
  body?: string | null;
  options?: {
    followRedirects?: boolean;
    insecureTls?: boolean;
    timeoutMs?: number;
  };
}

function badRequest(message: string) {
  return NextResponse.json({ error: message }, { status: 400 });
}

// ── Rate limiting (hosted mode only) ────────────────────────────────────────
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 60;
const hits = new Map<string, number[]>();

function clientKey(req: NextRequest): string {
  // Prefer headers set by the platform edge over the client-controlled first X-Forwarded-For hop.
  return (
    req.headers.get("x-real-ip") ||
    req.headers.get("x-vercel-forwarded-for") ||
    req.headers.get("x-forwarded-for")?.split(",").pop()?.trim() ||
    "unknown"
  );
}

function isRateLimited(key: string): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter(
    (t) => now - t < RATE_LIMIT_WINDOW_MS,
  );
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) {
    for (const [k, v] of hits)
      if (v.every((t) => now - t >= RATE_LIMIT_WINDOW_MS)) hits.delete(k);
  }
  return recent.length > RATE_LIMIT_MAX_REQUESTS;
}

const BINARY_TYPE =
  /^(image|audio|video|font)\/|^application\/(octet-stream|pdf|zip|gzip|x-gzip|x-tar|vnd\.|wasm|msword)/i;

function decodeText(buf: Buffer, contentType: string): string {
  const charset = /charset=["']?([\w-]+)/i.exec(contentType)?.[1];
  if (charset && !/^utf-?8$/i.test(charset)) {
    try {
      return new TextDecoder(charset).decode(buf);
    } catch {
      /* unknown charset → utf-8 */
    }
  }
  return buf.toString("utf-8");
}

export async function POST(req: NextRequest) {
  const denied = guardClient(req);
  if (denied) return denied;

  const local = isLocalMode();
  if (!local && isRateLimited(clientKey(req))) {
    return NextResponse.json(
      {
        error: `You're sending requests too quickly — max ${RATE_LIMIT_MAX_REQUESTS} per minute. Wait a moment and try again.`,
      },
      { status: 429 },
    );
  }

  let payload: ProxyRequestBody;
  try {
    payload = await req.json();
  } catch {
    return badRequest("Request body must be valid JSON.");
  }

  const method = String(payload.method ?? "").toUpperCase();
  if (!ALLOWED_METHODS.has(method))
    return badRequest(`Unsupported method "${payload.method}".`);

  let target: URL;
  try {
    target = new URL(String(payload.url ?? ""));
  } catch {
    return badRequest(
      "Enter a valid absolute URL, e.g. https://api.example.com/v1/resource",
    );
  }
  if (target.protocol !== "http:" && target.protocol !== "https:")
    return badRequest("URL must start with http:// or https://");

  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(payload.headers ?? {})) {
    if (typeof v !== "string" || !k.trim()) continue;
    if (STRIPPED_REQUEST_HEADERS.has(k.toLowerCase())) continue;
    // Cookie is only forwarded in local mode (it's the user's own tool talking to their own services).
    if (k.toLowerCase() === "cookie" && !local) continue;
    headers[k] = v;
  }
  if (!Object.keys(headers).some((k) => k.toLowerCase() === "user-agent"))
    headers["user-agent"] = "Wire/2.0";

  const canHaveBody = method !== "GET" && method !== "HEAD";
  const body =
    canHaveBody && typeof payload.body === "string" && payload.body !== ""
      ? payload.body
      : null;

  const opts = payload.options ?? {};
  const timeoutMs = Math.min(
    local ? MAX_TIMEOUT_MS : DEFAULT_TIMEOUT_MS,
    Math.max(
      1000,
      typeof opts.timeoutMs === "number" ? opts.timeoutMs : DEFAULT_TIMEOUT_MS,
    ),
  );

  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(new Error("timeout")),
    timeoutMs,
  );
  req.signal.addEventListener("abort", () => controller.abort());
  const started = performance.now();

  try {
    const result = await performProxyRequest({
      url: target,
      method,
      headers,
      body,
      signal: controller.signal,
      resolve: local ? resolveAnyAddresses : resolvePublicAddresses,
      followRedirects: opts.followRedirects !== false,
      insecureTls: local && opts.insecureTls === true,
      maxBytes: local ? 50 * 1024 * 1024 : 10 * 1024 * 1024,
      maxRedirects: 10,
    });

    const responseHeaders: Record<string, string> = {};
    for (const [k, v] of Object.entries(result.headers)) {
      if (STRIPPED_RESPONSE_HEADERS.has(k)) continue;
      if (k === "set-cookie") {
        if (local) responseHeaders[k] = (Array.isArray(v) ? v : [v]).join("\n");
        continue;
      }
      responseHeaders[k] = Array.isArray(v) ? v.join(", ") : v;
    }

    const contentType = responseHeaders["content-type"] ?? "";
    const binary = result.body.length > 0 && BINARY_TYPE.test(contentType);
    const t = result.timing;

    return NextResponse.json({
      status: result.status,
      statusText: result.statusText,
      ok: result.status >= 200 && result.status < 300,
      headers: responseHeaders,
      body: binary
        ? result.body.toString("base64")
        : decodeText(result.body, contentType),
      bodyEncoding: binary ? "base64" : "utf8",
      contentType,
      sizeBytes: result.body.length,
      durationMs: Math.round(performance.now() - started),
      truncated: result.truncated,
      finalUrl: result.finalUrl,
      redirects: result.redirects,
      timing: {
        total: t.total,
        dns: t.dns,
        connect: t.connect,
        tls: t.tls,
        ttfb: t.ttfb,
        download: t.download,
      },
    });
  } catch (err) {
    const durationMs = Math.round(performance.now() - started);
    let message: string;
    let statusText = "Network Error";
    if (err instanceof BlockedHostError) {
      message = err.message;
      statusText = "Blocked";
    } else if (
      controller.signal.aborted &&
      (controller.signal.reason as Error | undefined)?.message === "timeout"
    ) {
      message = `The request timed out after ${Math.round(timeoutMs / 1000)}s.`;
      statusText = "Timeout";
    } else if (err instanceof Error && err.name === "AbortError") {
      message = "Request cancelled.";
      statusText = "Cancelled";
    } else if (err instanceof Error) {
      const code = (err as NodeJS.ErrnoException).code;
      message = describeNetworkError(err, code);
    } else {
      message = "The request failed.";
    }
    return NextResponse.json({
      error: message,
      status: null,
      statusText,
      durationMs,
    });
  } finally {
    clearTimeout(timer);
  }
}

function describeNetworkError(err: Error, code?: string): string {
  switch (code) {
    case "ENOTFOUND":
      return `Could not resolve the host name (${err.message}).`;
    case "ECONNREFUSED":
      return "Connection refused — nothing is listening on that host and port.";
    case "ECONNRESET":
      return "The connection was reset by the server.";
    case "ETIMEDOUT":
      return "The connection timed out.";
    case "DEPTH_ZERO_SELF_SIGNED_CERT":
    case "SELF_SIGNED_CERT_IN_CHAIN":
    case "UNABLE_TO_VERIFY_LEAF_SIGNATURE":
    case "CERT_HAS_EXPIRED":
    case "ERR_TLS_CERT_ALTNAME_INVALID":
      return `TLS certificate problem (${code}). In local mode you can enable "Skip TLS verification" in the request's Settings tab.`;
    default:
      return err.message || "The request failed.";
  }
}
