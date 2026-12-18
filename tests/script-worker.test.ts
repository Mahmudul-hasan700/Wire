/* eslint-disable @typescript-eslint/no-explicit-any */
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = fs.readFileSync(
  path.join(__dirname, "../public/script-worker.js"),
  "utf8",
);

/** Loads the real worker file into a fake worker global and runs one message through it. */
async function run(data: Record<string, unknown>) {
  return new Promise<any>((resolve) => {
    const self: any = { postMessage: (m: any) => resolve(m.result) };
    vm.runInNewContext(SRC, {
      self,
      Object,
      Promise,
      JSON,
      Array,
      String,
      Number,
      Error,
      RegExp,
      Math,
      Date,
    });
    self.onmessage({ data });
  });
}

const response = {
  status: 200,
  statusText: "OK",
  ok: true,
  headers: { "Content-Type": "application/json" },
  body: '{"id":7,"tags":["a","b"],"user":{"name":"ann"}}',
  durationMs: 12,
};

describe("script worker", () => {
  it("pre-request: env.get/set/unset produce a patch", async () => {
    const r = await run({
      kind: "pre",
      script:
        "env.set('t', env.get('a') + '!'); env.unset('gone'); console.log('hi', {x:1})",
      env: { a: "1", gone: "x" },
    });
    expect(r.error).toBeUndefined();
    expect(r.envPatch).toEqual({ t: "1!" });
    expect(r.envRemoved).toEqual(["gone"]);
    expect(r.logs).toEqual([{ level: "log", message: 'hi {"x":1}' }]);
  });

  it("test: matchers, negation, async tests, chained env.set", async () => {
    const script = `
      const j = response.json();
      test("status", () => expect(response.status).toBe(200));
      test("has id", () => expect(j).toHaveProperty("id", 7));
      test("nested", () => expect(j).toHaveProperty("user.name", "ann"));
      test("contains", () => expect(j.tags).toContain("b"));
      test("not", () => expect(j.id).not.toBe(8));
      test("header ci", () => expect(response.header("content-type")).toMatch(/json/));
      test("one of", () => expect(response.status).toBeOneOf([200, 201]));
      test("schema", () => expect(j).toMatchSchema({ type: "object", required: ["id"], properties: { id: { type: "integer" }, tags: { type: "array", items: { type: "string" } } } }));
      test("async", async () => { await Promise.resolve(); expect(1).toBe(1); });
      test("failing", () => expect(j.id).toBe(1));
      test("failing async", async () => { await Promise.resolve(); expect(j.id).toBeLessThan(1); });
      env.set("token", String(j.id));
    `;
    const r = await run({ kind: "test", script, env: {}, response });
    expect(r.error).toBeUndefined();
    const failed = r.tests
      .filter((t: any) => !t.passed)
      .map((t: any) => t.description);
    expect(failed).toEqual(["failing", "failing async"]);
    expect(r.tests).toHaveLength(11);
    expect(r.envPatch).toEqual({ token: "7" });
  });

  it("schema mismatch gives a readable error", async () => {
    const r = await run({
      kind: "test",
      script: `test("s", () => expect(response.json()).toMatchSchema({ properties: { id: { type: "string" } } }))`,
      env: {},
      response,
    });
    expect(r.tests[0].passed).toBe(false);
    expect(r.tests[0].error).toMatch(/\$\.id: expected string, got number/);
  });

  it("reports syntax and runtime errors", async () => {
    expect(
      (await run({ kind: "pre", script: "let = ;", env: {} })).error,
    ).toBeTruthy();
    expect(
      (await run({ kind: "pre", script: "null.x", env: {} })).error,
    ).toMatch(/null/);
  });

  it("removes network-capable globals from the worker scope", async () => {
    const self: any = {
      postMessage: () => {},
      fetch: () => "net",
      XMLHttpRequest: function () {},
      WebSocket: function () {},
    };
    vm.runInNewContext(SRC, {
      self,
      Object,
      Promise,
      JSON,
      Array,
      String,
      Number,
      Error,
      RegExp,
      Math,
      Date,
    });
    self.onmessage({ data: { kind: "pre", script: "", env: {} } });
    expect(self.fetch).toBeUndefined();
    expect(self.XMLHttpRequest).toBeUndefined();
    expect(self.WebSocket).toBeUndefined();
  });
});
