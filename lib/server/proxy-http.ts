import http from "node:http";
import https from "node:https";
import zlib from "node:zlib";
import type { ResolvedAddress } from "./ip-guard";

export interface HopTiming {
  dns: number;
  connect: number | null;
  tls: number | null;
  ttfb: number | null;
  download: number | null;
  total: number;
}

export interface HttpResult {
  status: number;
  statusText: string;
  headers: Record<string, string | string[]>;
  body: Buffer;
  truncated: boolean;
  finalUrl: string;
  redirects: string[];
  timing: HopTiming;
}

export interface ProxyRequestOptions {
  url: URL;
  method: string;
  headers: Record<string, string>;
  body?: string | null;
  signal: AbortSignal;
  /** Resolves (and validates) the addresses a hostname may connect to. */
  resolve: (hostname: string) => Promise<ResolvedAddress[]>;
  followRedirects: boolean;
  insecureTls: boolean;
  maxBytes: number;
  maxRedirects?: number;
}

function abortError(): Error {
  const e = new Error("Request cancelled.");
  e.name = "AbortError";
  return e;
}

function decoderFor(
  encoding: string | undefined,
): zlib.Gunzip | zlib.Inflate | zlib.BrotliDecompress | null {
  switch ((encoding ?? "").trim().toLowerCase()) {
    case "gzip":
    case "x-gzip":
      return zlib.createGunzip();
    case "deflate":
      return zlib.createInflate();
    case "br":
      return zlib.createBrotliDecompress();
    default:
      return null;
  }
}

async function requestOnce(
  opts: ProxyRequestOptions,
  url: URL,
  method: string,
  headers: Record<string, string>,
  body: string | null,
): Promise<Omit<HttpResult, "finalUrl" | "redirects">> {
  const t0 = performance.now();
  const addrs = await opts.resolve(url.hostname);
  const dns = performance.now() - t0;
  if (opts.signal.aborted) throw abortError();

  // Connect only to the addresses we validated — never re-resolve.
  const lookup = (
    _host: string,
    options: unknown,
    cb: (...args: unknown[]) => void,
  ) => {
    const wantAll =
      typeof options === "object" &&
      options !== null &&
      (options as { all?: boolean }).all;
    if (wantAll)
      cb(
        null,
        addrs.map((a) => ({ address: a.address, family: a.family })),
      );
    else cb(null, addrs[0].address, addrs[0].family);
  };

  const isHttps = url.protocol === "https:";
  const payload = body === null ? null : Buffer.from(body, "utf8");
  const reqHeaders: Record<string, string> = { ...headers };
  const hasHeader = (name: string) =>
    Object.keys(reqHeaders).some((k) => k.toLowerCase() === name);
  if (!hasHeader("accept-encoding"))
    reqHeaders["accept-encoding"] = "gzip, deflate, br";
  if (payload && !hasHeader("content-length"))
    reqHeaders["content-length"] = String(payload.length);
  if (url.username || url.password) {
    if (!hasHeader("authorization")) {
      reqHeaders["authorization"] =
        "Basic " +
        Buffer.from(
          `${decodeURIComponent(url.username)}:${decodeURIComponent(url.password)}`,
        ).toString("base64");
    }
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const fail = (err: unknown) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    const mod = isHttps ? https : http;
    const req = mod.request({
      protocol: url.protocol,
      hostname: url.hostname.replace(/^\[|\]$/g, ""),
      port: url.port || (isHttps ? 443 : 80),
      path: url.pathname + url.search,
      method,
      headers: reqHeaders,
      agent: false,
      lookup: lookup as never,
      rejectUnauthorized: !opts.insecureTls,
    });

    let tSocket = 0;
    let tConnect: number | null = null;
    let tSecure: number | null = null;
    let tSent: number | null = null;
    let tResponse: number | null = null;

    req.on("socket", (socket) => {
      tSocket = performance.now();
      socket.once("connect", () => {
        tConnect = performance.now();
      });
      socket.once("secureConnect", () => {
        tSecure = performance.now();
      });
    });
    req.on("finish", () => {
      tSent = performance.now();
    });

    const onAbort = () => req.destroy(abortError());
    opts.signal.addEventListener("abort", onAbort, { once: true });
    const cleanup = () => opts.signal.removeEventListener("abort", onAbort);

    req.on("error", (err) => {
      cleanup();
      fail(opts.signal.aborted ? abortError() : err);
    });

    req.on("response", (res) => {
      tResponse = performance.now();
      const chunks: Buffer[] = [];
      let size = 0;
      let truncated = false;

      const noBody =
        method === "HEAD" || res.statusCode === 204 || res.statusCode === 304;
      const decoder = noBody
        ? null
        : decoderFor(res.headers["content-encoding"]);
      const source: NodeJS.ReadableStream = decoder ? res.pipe(decoder) : res;

      const finish = () => {
        if (settled) return;
        settled = true;
        cleanup();
        const tEnd = performance.now();
        const connectEnd = tConnect ?? tSocket;
        resolve({
          status: res.statusCode ?? 0,
          statusText: res.statusMessage ?? "",
          headers: res.headers as Record<string, string | string[]>,
          body: Buffer.concat(chunks),
          truncated,
          timing: {
            dns,
            connect:
              tConnect !== null ? Math.max(0, connectEnd - tSocket) : null,
            tls:
              tSecure !== null && tConnect !== null
                ? Math.max(0, tSecure - tConnect)
                : null,
            ttfb:
              tSent !== null && tResponse !== null
                ? Math.max(0, tResponse - tSent)
                : null,
            download: Math.max(0, tEnd - (tResponse ?? tEnd)),
            total: tEnd - t0,
          },
        });
      };

      source.on("data", (chunk: Buffer) => {
        if (truncated) return;
        const remaining = opts.maxBytes - size;
        if (chunk.length > remaining) {
          if (remaining > 0) chunks.push(chunk.subarray(0, remaining));
          size = opts.maxBytes;
          truncated = true;
          res.destroy();
          decoder?.destroy();
          finish();
          return;
        }
        chunks.push(chunk);
        size += chunk.length;
      });
      source.on("end", finish);
      source.on("error", (err) => {
        cleanup();
        if (truncated) return finish();
        fail(err);
      });
      res.on("error", (err) => {
        cleanup();
        if (truncated) return finish();
        fail(err);
      });
      res.on("close", () => {
        // Server dropped the connection mid-body: return what we have if anything arrived.
        if (!settled && res.complete === false && !truncated)
          fail(
            new Error("The connection closed before the response finished."),
          );
      });
    });

    if (payload) req.write(payload);
    req.end();
  });
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export async function performProxyRequest(
  opts: ProxyRequestOptions,
): Promise<HttpResult> {
  const maxRedirects = opts.maxRedirects ?? 10;
  let url = opts.url;
  let method = opts.method;
  let headers = { ...opts.headers };
  let body: string | null = opts.body ?? null;
  const redirects: string[] = [];
  const started = performance.now();

  for (let hop = 0; ; hop++) {
    const res = await requestOnce(opts, url, method, headers, body);
    const location = res.headers.location;
    if (
      opts.followRedirects &&
      REDIRECT_STATUSES.has(res.status) &&
      typeof location === "string"
    ) {
      if (hop >= maxRedirects)
        throw new Error(`Too many redirects (more than ${maxRedirects}).`);
      let next: URL;
      try {
        next = new URL(location, url);
      } catch {
        return {
          ...res,
          finalUrl: url.toString(),
          redirects,
          timing: { ...res.timing, total: performance.now() - started },
        };
      }
      if (next.protocol !== "http:" && next.protocol !== "https:")
        throw new Error(`Redirect to unsupported protocol ${next.protocol}`);
      const dropBody =
        res.status === 303 ||
        ((res.status === 301 || res.status === 302) && method === "POST");
      if (dropBody) {
        method = method === "HEAD" ? "HEAD" : "GET";
        body = null;
        headers = Object.fromEntries(
          Object.entries(headers).filter(
            ([k]) =>
              !["content-type", "content-length", "transfer-encoding"].includes(
                k.toLowerCase(),
              ),
          ),
        );
      }
      if (next.origin !== url.origin) {
        headers = Object.fromEntries(
          Object.entries(headers).filter(
            ([k]) =>
              !["authorization", "cookie", "proxy-authorization"].includes(
                k.toLowerCase(),
              ),
          ),
        );
      }
      redirects.push(next.toString());
      url = next;
      continue;
    }
    return {
      ...res,
      finalUrl: url.toString(),
      redirects,
      timing: { ...res.timing, total: performance.now() - started },
    };
  }
}
