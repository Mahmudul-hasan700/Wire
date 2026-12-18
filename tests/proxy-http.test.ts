import http from "node:http";
import zlib from "node:zlib";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  performProxyRequest,
  type ProxyRequestOptions,
} from "@/lib/server/proxy-http";
import {
  resolveAnyAddresses,
  resolvePublicAddresses,
} from "@/lib/server/ip-guard";

let server: http.Server;
let base: string;
let lastReq: {
  method?: string;
  url?: string;
  headers: http.IncomingHttpHeaders;
  body: string;
} | null = null;

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      lastReq = {
        method: req.method,
        url: req.url,
        headers: req.headers,
        body: Buffer.concat(chunks).toString(),
      };
      const url = req.url ?? "";
      if (url === "/gzip") {
        res.writeHead(200, {
          "content-type": "application/json",
          "content-encoding": "gzip",
        });
        res.end(zlib.gzipSync(JSON.stringify({ ok: true })));
      } else if (url === "/br") {
        res.writeHead(200, {
          "content-encoding": "br",
          "content-type": "text/plain",
        });
        res.end(zlib.brotliCompressSync("brotli works"));
      } else if (url === "/r1") {
        res.writeHead(302, { location: "/r2" }).end();
      } else if (url === "/r2") {
        res.writeHead(301, { location: "/final" }).end();
      } else if (url === "/post-redirect") {
        res.writeHead(303, { location: "/final" }).end();
      } else if (url === "/final") {
        res.writeHead(200, {
          "content-type": "text/plain",
          "set-cookie": ["a=1", "b=2"],
        });
        res.end("final");
      } else if (url === "/big") {
        res.writeHead(200, { "content-type": "text/plain" });
        res.end("x".repeat(5000));
      } else if (url === "/bomb") {
        res.writeHead(200, { "content-encoding": "gzip" });
        res.end(zlib.gzipSync("a".repeat(2_000_000)));
      } else if (url === "/slow") {
        setTimeout(() => res.end("late"), 3000);
      } else {
        res.writeHead(200, { "content-type": "text/plain" });
        res.end("hello");
      }
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());

function opts(
  over: Partial<ProxyRequestOptions> & { path: string },
): ProxyRequestOptions {
  return {
    url: new URL(base + over.path),
    method: "GET",
    headers: {},
    signal: new AbortController().signal,
    resolve: resolveAnyAddresses,
    followRedirects: true,
    insecureTls: false,
    maxBytes: 1024 * 1024,
    ...over,
  };
}

describe("performProxyRequest", () => {
  it("returns status, body and timings", async () => {
    const r = await performProxyRequest(opts({ path: "/" }));
    expect(r.status).toBe(200);
    expect(r.body.toString()).toBe("hello");
    expect(r.timing.total).toBeGreaterThan(0);
    expect(r.timing.ttfb).not.toBeNull();
    expect(r.timing.connect).not.toBeNull();
  });

  it("sends method, headers and body, and sets content-length", async () => {
    await performProxyRequest(
      opts({
        path: "/echo",
        method: "POST",
        headers: { "x-test": "1" },
        body: '{"a":"é"}',
      }),
    );
    expect(lastReq?.method).toBe("POST");
    expect(lastReq?.headers["x-test"]).toBe("1");
    expect(lastReq?.body).toBe('{"a":"é"}');
    expect(lastReq?.headers["content-length"]).toBe(
      String(Buffer.byteLength('{"a":"é"}')),
    );
  });

  it("decodes gzip and brotli", async () => {
    expect(
      (await performProxyRequest(opts({ path: "/gzip" }))).body.toString(),
    ).toBe('{"ok":true}');
    expect(
      (await performProxyRequest(opts({ path: "/br" }))).body.toString(),
    ).toBe("brotli works");
  });

  it("follows redirects and records the chain", async () => {
    const r = await performProxyRequest(opts({ path: "/r1" }));
    expect(r.body.toString()).toBe("final");
    expect(r.redirects).toEqual([`${base}/r2`, `${base}/final`]);
    expect(r.finalUrl).toBe(`${base}/final`);
    expect(r.headers["set-cookie"]).toEqual(["a=1", "b=2"]);
  });

  it("switches POST to GET and drops the body on 303", async () => {
    await performProxyRequest(
      opts({
        path: "/post-redirect",
        method: "POST",
        body: "x=1",
        headers: { "content-type": "text/plain" },
      }),
    );
    expect(lastReq?.method).toBe("GET");
    expect(lastReq?.body).toBe("");
  });

  it("returns the 3xx response when followRedirects is off", async () => {
    const r = await performProxyRequest(
      opts({ path: "/r1", followRedirects: false }),
    );
    expect(r.status).toBe(302);
    expect(r.redirects).toEqual([]);
  });

  it("truncates at maxBytes, including decompressed size (zip-bomb safe)", async () => {
    const big = await performProxyRequest(
      opts({ path: "/big", maxBytes: 1000 }),
    );
    expect(big.truncated).toBe(true);
    expect(big.body.length).toBe(1000);
    const bomb = await performProxyRequest(
      opts({ path: "/bomb", maxBytes: 10_000 }),
    );
    expect(bomb.truncated).toBe(true);
    expect(bomb.body.length).toBe(10_000);
  });

  it("aborts via signal", async () => {
    const ac = new AbortController();
    setTimeout(() => ac.abort(), 100);
    await expect(
      performProxyRequest(opts({ path: "/slow", signal: ac.signal })),
    ).rejects.toMatchObject({ name: "AbortError" });
  });

  it("hosted mode refuses loopback targets before connecting", async () => {
    await expect(
      performProxyRequest(opts({ path: "/", resolve: resolvePublicAddresses })),
    ).rejects.toThrow(/blocked/);
  });
});
