import { describe, expect, it } from "vitest";
import { queryJsonPath } from "@/lib/json-path";
import { diffLines } from "@/lib/diff";
import { generateCode } from "@/lib/codegen";
import { buildRequest } from "@/lib/send-request";
import { interpolateEnvVars } from "@/lib/utils";
import {
  emptyDraft,
  sanitizeHistory,
  sanitizeTabsState,
} from "@/lib/storage-sanitizers";
import {
  buildWorkspaceExport,
  decryptText,
  encryptText,
  isEncryptedFile,
  parseImport,
} from "@/lib/workspace";
import { parseCurlCommand } from "@/lib/curl-import";

const env = [
  { key: "host", value: "https://api.test", enabled: true },
  { key: "off", value: "x", enabled: false },
];

describe("variables", () => {
  it("interpolates env and dynamic variables", () => {
    expect(interpolateEnvVars("{{host}}/a/{{off}}", env)).toBe(
      "https://api.test/a/{{off}}",
    );
    expect(interpolateEnvVars("{{$uuid}}", [])).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(interpolateEnvVars("{{$timestamp}}", [])).toMatch(/^\d{10}$/);
    expect(interpolateEnvVars("{{$nope}}", [])).toBe("{{$nope}}");
  });
});

describe("buildRequest", () => {
  const kv = (key: string, value: string, enabled = true) => ({
    id: key + value,
    key,
    value,
    enabled,
  });
  it("keeps repeated query params", () => {
    const b = buildRequest({
      ...emptyDraft(),
      url: "https://x.test/p?a=1",
      params: [kv("tag", "a"), kv("tag", "b")],
    });
    expect(b.url).toBe("https://x.test/p?a=1&tag=a&tag=b");
  });
  it("form, graphql and json bodies", () => {
    const form = buildRequest({
      ...emptyDraft(),
      method: "POST",
      url: "https://x.test",
      bodyType: "form",
      formFields: [kv("a b", "c&d")],
    });
    expect(form.body).toBe("a+b=c%26d");
    expect(form.headers["content-type"]).toBe(
      "application/x-www-form-urlencoded",
    );
    const gql = buildRequest({
      ...emptyDraft(),
      method: "POST",
      url: "https://x.test",
      bodyType: "graphql",
      body: "{ me { id } }",
      graphqlVariables: '{"a":1}',
    });
    expect(JSON.parse(gql.body!)).toEqual({
      query: "{ me { id } }",
      variables: { a: 1 },
    });
    expect(
      buildRequest({
        ...emptyDraft(),
        method: "POST",
        url: "https://x.test",
        bodyType: "graphql",
        body: "{x}",
        graphqlVariables: "{bad",
      }).error,
    ).toMatch(/valid JSON/);
  });
  it("GET never sends a body; text body gets text/plain", () => {
    expect(
      buildRequest({
        ...emptyDraft(),
        url: "https://x.test",
        bodyType: "json",
        body: "{}",
      }).body,
    ).toBeNull();
    expect(
      buildRequest({
        ...emptyDraft(),
        method: "PUT",
        url: "https://x.test",
        bodyType: "text",
        body: "hi",
      }).headers["content-type"],
    ).toMatch(/text\/plain/);
  });
  it("apiKey in query is sent but not shown in displayUrl", () => {
    const b = buildRequest({
      ...emptyDraft(),
      url: "https://x.test",
      auth: {
        type: "apiKey",
        apiKeyName: "k",
        apiKeyValue: "secret",
        apiKeyLocation: "query",
      },
    });
    expect(b.url).toContain("k=secret");
    expect(b.displayUrl).not.toContain("secret");
  });
});

describe("codegen", () => {
  const d = {
    ...emptyDraft(),
    method: "POST" as const,
    url: "{{host}}/u",
    bodyType: "json" as const,
    body: '{"n":1}',
    headers: [{ id: "1", key: "X-A", value: "b", enabled: true }],
  };
  it("generates every language with the resolved url and body", () => {
    for (const lang of ["curl", "fetch", "axios", "python", "go"] as const) {
      const code = generateCode(lang, d, env);
      expect(code).toContain("https://api.test/u");
      expect(code).toContain("X-A");
    }
    expect(generateCode("curl", d, env)).toContain("--data-raw '{\"n\":1}'");
    expect(generateCode("fetch", d, env)).toContain("JSON.stringify({");
    expect(generateCode("python", d, env)).toContain("requests.request");
    expect(generateCode("go", d, env)).toContain("strings.NewReader");
  });
  it("round-trips through curl import", () => {
    const parsed = parseCurlCommand(generateCode("curl", d, env));
    expect(parsed.request.method).toBe("POST");
    expect(parsed.request.url).toContain("https://api.test/u");
    expect(JSON.parse(parsed.request.body)).toEqual({ n: 1 });
  });
});

describe("json path + diff", () => {
  const doc = {
    a: [
      { id: 1, n: { x: "p" } },
      { id: 2, n: { x: "q" } },
    ],
    b: { id: 3 },
  };
  it("queries", () => {
    expect(queryJsonPath(doc, "$.a[0].id")).toEqual([1]);
    expect(queryJsonPath(doc, "$.a[*].n.x")).toEqual(["p", "q"]);
    expect(queryJsonPath(doc, "$..id").sort()).toEqual([1, 2, 3]);
    expect(queryJsonPath(doc, "a[-1].id")).toEqual([2]);
    expect(queryJsonPath(doc, "$.missing")).toEqual([]);
    expect(() => queryJsonPath(doc, "$.a[?(@.id>1)]")).toThrow();
  });
  it("diffs lines", () => {
    const d = diffLines("a\nb\nc", "a\nx\nc\nd");
    expect(d.filter((l) => l.type === "del").map((l) => l.text)).toEqual(["b"]);
    expect(d.filter((l) => l.type === "add").map((l) => l.text)).toEqual([
      "x",
      "d",
    ]);
  });
});

describe("sanitizers", () => {
  it("migrates the legacy single-draft shape into tabs", () => {
    const s = sanitizeTabsState({
      method: "POST",
      url: "https://x.test",
      body: "{}",
      bodyType: "json",
    });
    expect(s.tabs).toHaveLength(1);
    expect(s.tabs[0].draft.method).toBe("POST");
    expect(s.tabs[0].draft.followRedirects).toBe(true);
    expect(s.activeId).toBe(s.tabs[0].id);
  });
  it("always yields at least one tab and a valid active id", () => {
    expect(sanitizeTabsState(null).tabs).toHaveLength(1);
    const t = sanitizeTabsState({
      tabs: [{ id: "a", draft: {} }],
      activeId: "zzz",
    });
    expect(t.activeId).toBe("a");
  });
  it("reads legacy history timing and keeps testResult", () => {
    const [h] = sanitizeHistory([
      {
        id: "1",
        method: "GET",
        url: "u",
        status: 200,
        timing: { total: { label: "Total", ms: 42 } },
        testResult: { logs: [], tests: [{ description: "t", passed: true }] },
      },
    ]);
    expect(h.timing.total).toBe(42);
    expect(h.testResult?.tests).toHaveLength(1);
  });
});

describe("workspace import/export", () => {
  it("wire backup round-trips with fresh ids", () => {
    const json = buildWorkspaceExport({
      collections: [{ id: "c1", name: "C", requestIds: ["e1"] }],
      entries: [
        {
          ...emptyDraft(),
          id: "e1",
          name: "R",
          updatedAt: 1,
          url: "https://x.test",
        },
      ],
      environments: [
        {
          id: "env1",
          name: "E",
          vars: [{ id: "v", key: "k", value: "v", enabled: true }],
        },
      ],
    });
    const r = parseImport(json);
    expect(r.kind).toBe("wire");
    expect(r.entries[0].id).not.toBe("e1");
    expect(r.collections[0].requestIds).toEqual([r.entries[0].id]);
    expect(r.environments[0].vars[0].key).toBe("k");
  });

  it("encrypts and decrypts, and rejects a wrong passphrase", async () => {
    const enc = await encryptText("secret data", "pw");
    expect(isEncryptedFile(enc)).toBe(true);
    expect(enc).not.toContain("secret data");
    expect(await decryptText(enc, "pw")).toBe("secret data");
    await expect(decryptText(enc, "nope")).rejects.toThrow(/Wrong passphrase/);
  });

  it("imports a Postman v2.1 collection", () => {
    const pm = {
      info: {
        name: "Pets",
        schema:
          "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
      },
      variable: [{ key: "base", value: "https://pets.test" }],
      item: [
        {
          name: "Folder",
          item: [
            {
              name: "Create",
              event: [{ listen: "test" }],
              request: {
                method: "POST",
                header: [{ key: "X", value: "1", disabled: true }],
                url: {
                  raw: "{{base}}/pets?x=1",
                  query: [{ key: "x", value: "1" }],
                },
                body: { mode: "raw", raw: '{"n":1}' },
                auth: {
                  type: "bearer",
                  bearer: [{ key: "token", value: "T" }],
                },
              },
            },
          ],
        },
        {
          name: "Login",
          request: {
            method: "POST",
            url: "{{base}}/login",
            body: {
              mode: "urlencoded",
              urlencoded: [{ key: "u", value: "a" }],
            },
          },
        },
        {
          name: "Upload",
          request: {
            method: "POST",
            url: "{{base}}/up",
            body: { mode: "formdata", formdata: [] },
          },
        },
      ],
    };
    const r = parseImport(JSON.stringify(pm));
    expect(r.kind).toBe("postman");
    expect(r.entries.map((e) => e.name)).toEqual([
      "Folder / Create",
      "Login",
      "Upload",
    ]);
    const [create, login] = r.entries;
    expect(create.url).toBe("{{base}}/pets");
    expect(create.params).toHaveLength(1);
    expect(create.bodyType).toBe("json");
    expect(create.auth).toMatchObject({ type: "bearer", token: "T" });
    expect(create.headers[0].enabled).toBe(false);
    expect(login.bodyType).toBe("form");
    expect(r.environments[0].vars[0]).toMatchObject({
      key: "base",
      value: "https://pets.test",
    });
    expect(r.warnings.length).toBe(2);
  });

  it("imports an OpenAPI 3 spec from YAML", () => {
    const yaml = `
openapi: 3.0.0
info: { title: Pet API }
servers: [{ url: "https://pets.test/v1/" }]
paths:
  /pets/{id}:
    parameters: [{ name: id, in: path, required: true, schema: { type: integer, example: 5 } }]
    get:
      summary: Get pet
      parameters: [{ name: verbose, in: query, schema: { type: boolean } }]
  /pets:
    post:
      operationId: createPet
      requestBody:
        content:
          application/json:
            schema: { $ref: "#/components/schemas/Pet" }
components:
  schemas:
    Pet:
      type: object
      properties: { name: { type: string }, age: { type: integer }, tags: { type: array, items: { type: string } } }
`;
    const r = parseImport(yaml);
    expect(r.kind).toBe("openapi");
    const get = r.entries.find((e) => e.name === "Get pet")!;
    expect(get.url).toBe("{{baseUrl}}/pets/{{id}}");
    expect(get.params[0]).toMatchObject({ key: "verbose", enabled: false });
    const post = r.entries.find((e) => e.name === "createPet")!;
    expect(JSON.parse(post.body)).toEqual({
      name: "string",
      age: 0,
      tags: ["string"],
    });
    expect(r.environments[0].vars.map((v) => [v.key, v.value])).toEqual([
      ["baseUrl", "https://pets.test/v1"],
      ["id", "5"],
    ]);
  });

  it("rejects unknown files", () => {
    expect(() => parseImport("{}")).toThrow(/Unrecognised/);
    expect(() => parseImport("[[[")).toThrow();
  });
});
