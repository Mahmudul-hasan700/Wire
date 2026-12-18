import YAML from "yaml";
import type {
  AuthConfig,
  BodyType,
  Collection,
  CollectionEntry,
  Environment,
  HttpMethod,
  KeyValuePair,
} from "./types";
import {
  emptyDraft,
  sanitizeCollectionEntries,
  sanitizeCollections,
  sanitizeEnvironments,
} from "./storage-sanitizers";
import { genId } from "./utils";

export interface WorkspaceFile {
  wire: 1;
  exportedAt: number;
  collections: Collection[];
  entries: CollectionEntry[];
  environments: Environment[];
}

export interface ImportResult {
  kind: "wire" | "postman" | "postman-env" | "openapi";
  collections: Collection[];
  entries: CollectionEntry[];
  environments: Environment[];
  warnings: string[];
}

export function buildWorkspaceExport(
  data: Omit<WorkspaceFile, "wire" | "exportedAt">,
): string {
  const file: WorkspaceFile = { wire: 1, exportedAt: Date.now(), ...data };
  return JSON.stringify(file, null, 2);
}

// ── Encryption (AES-GCM, key from passphrase via PBKDF2) ────────────────────
const PBKDF2_ITERATIONS = 250_000;

function toB64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromB64(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  usage: KeyUsage,
): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    [usage],
  );
}

export async function encryptText(
  plain: string,
  passphrase: string,
): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, "encrypt");
  const data = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      new TextEncoder().encode(plain),
    ),
  );
  return JSON.stringify({
    wireEncrypted: 1,
    kdf: "PBKDF2-SHA256",
    iterations: PBKDF2_ITERATIONS,
    salt: toB64(salt),
    iv: toB64(iv),
    data: toB64(data),
  });
}

export function isEncryptedFile(text: string): boolean {
  try {
    const v = JSON.parse(text);
    return typeof v === "object" && v !== null && v.wireEncrypted === 1;
  } catch {
    return false;
  }
}

export async function decryptText(
  text: string,
  passphrase: string,
): Promise<string> {
  const v = JSON.parse(text) as {
    salt: string;
    iv: string;
    data: string;
    iterations?: number;
  };
  const key = await deriveKey(passphrase, fromB64(v.salt), "decrypt");
  try {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromB64(v.iv) },
      key,
      fromB64(v.data),
    );
    return new TextDecoder().decode(plain);
  } catch {
    throw new Error("Wrong passphrase, or the file is corrupted.");
  }
}

// ── Import ──────────────────────────────────────────────────────────────────
type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const asStr = (v: unknown, d = "") => (typeof v === "string" ? v : d);
const METHODS = new Set([
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "HEAD",
  "OPTIONS",
]);

function kv(key: string, value: string, enabled = true): KeyValuePair {
  return { id: genId(), key, value, enabled };
}

function parseAny(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    try {
      return YAML.parse(text);
    } catch {
      throw new Error("Not valid JSON or YAML.");
    }
  }
}

export function parseImport(text: string): ImportResult {
  const data = parseAny(text);
  if (!isObj(data))
    throw new Error("Unrecognised file: expected a JSON or YAML object.");
  if (data.wire === 1) return fromWire(data);
  if (isObj(data.info) && Array.isArray(data.item)) return fromPostman(data);
  if (
    Array.isArray(data.values) &&
    ("name" in data || "_postman_variable_scope" in data)
  )
    return fromPostmanEnv(data);
  if (
    (typeof data.openapi === "string" || typeof data.swagger === "string") &&
    isObj(data.paths)
  )
    return fromOpenApi(data);
  throw new Error(
    "Unrecognised file. Wire can import Wire backups, Postman collections/environments and OpenAPI/Swagger specs.",
  );
}

function fromWire(file: Json): ImportResult {
  const entries = sanitizeCollectionEntries(file.entries);
  const idMap = new Map<string, string>();
  entries.forEach((e) => {
    const id = genId();
    idMap.set(e.id, id);
    e.id = id;
  });
  const collections = sanitizeCollections(file.collections).map((c) => ({
    id: genId(),
    name: c.name,
    requestIds: c.requestIds
      .map((id) => idMap.get(id))
      .filter((x): x is string => !!x),
  }));
  const environments =
    Array.isArray(file.environments) && file.environments.length > 0
      ? sanitizeEnvironments(file.environments).map((env) => ({
          ...env,
          id: genId(),
          vars: env.vars.map((v) => ({ ...v, id: genId() })),
        }))
      : [];
  return { kind: "wire", collections, entries, environments, warnings: [] };
}

function fromPostmanEnv(data: Json): ImportResult {
  const values = (data.values as unknown[]).filter(isObj);
  const env: Environment = {
    id: genId(),
    name: asStr(data.name, "Imported environment"),
    vars: values.map((v) => ({
      id: genId(),
      key: asStr(v.key),
      value: asStr(v.value),
      enabled: v.enabled !== false,
    })),
  };
  return {
    kind: "postman-env",
    collections: [],
    entries: [],
    environments: [env],
    warnings: [],
  };
}

function fromPostman(data: Json): ImportResult {
  const warnings = new Set<string>();
  const entries: CollectionEntry[] = [];

  function walk(items: unknown[], prefix: string) {
    for (const raw of items) {
      if (!isObj(raw)) continue;
      const name = asStr(raw.name, "Untitled request");
      if (Array.isArray(raw.item)) {
        walk(raw.item, prefix ? `${prefix} / ${name}` : name);
      } else if (raw.request !== undefined) {
        entries.push(
          postmanRequest(raw, prefix ? `${prefix} / ${name}` : name, warnings),
        );
      }
    }
  }
  walk(data.item as unknown[], "");

  const collection: Collection = {
    id: genId(),
    name: asStr((data.info as Json).name, "Imported collection"),
    requestIds: entries.map((e) => e.id),
  };
  const vars = Array.isArray(data.variable)
    ? (data.variable as unknown[]).filter(isObj)
    : [];
  const environments: Environment[] = vars.length
    ? [
        {
          id: genId(),
          name: `${collection.name} variables`,
          vars: vars.map((v) => ({
            id: genId(),
            key: asStr(v.key),
            value: asStr(v.value),
            enabled: v.disabled !== true,
          })),
        },
      ]
    : [];
  return {
    kind: "postman",
    collections: [collection],
    entries,
    environments,
    warnings: [...warnings],
  };
}

function postmanRequest(
  item: Json,
  name: string,
  warnings: Set<string>,
): CollectionEntry {
  const draft = emptyDraft();
  const req = isObj(item.request) ? item.request : {};
  const m = asStr(req.method, "GET").toUpperCase();
  draft.method = (METHODS.has(m) ? m : "GET") as HttpMethod;

  const url = req.url;
  if (typeof url === "string") {
    const [base, query] = url.split("?");
    draft.url = base;
    if (query)
      draft.params = query.split("&").map((p) => {
        const [k, ...v] = p.split("=");
        return kv(decodeURIComponent(k), decodeURIComponent(v.join("=")));
      });
  } else if (isObj(url)) {
    const raw = asStr(url.raw);
    draft.url = raw.split("?")[0];
    if (Array.isArray(url.query)) {
      draft.params = (url.query as unknown[])
        .filter(isObj)
        .map((q) => kv(asStr(q.key), asStr(q.value), q.disabled !== true));
    }
  }

  if (Array.isArray(req.header)) {
    draft.headers = (req.header as unknown[])
      .filter(isObj)
      .map((h) => kv(asStr(h.key), asStr(h.value), h.disabled !== true));
  }

  const body = isObj(req.body) ? req.body : null;
  if (body) {
    const mode = asStr(body.mode);
    if (mode === "raw") {
      draft.body = asStr(body.raw);
      const lang =
        isObj(body.options) && isObj((body.options as Json).raw)
          ? asStr(((body.options as Json).raw as Json).language)
          : "";
      let isJson = lang === "json";
      if (!lang) {
        try {
          JSON.parse(draft.body);
          isJson = true;
        } catch {
          /* plain text */
        }
      }
      draft.bodyType = (
        draft.body.trim() ? (isJson ? "json" : "text") : "none"
      ) as BodyType;
    } else if (mode === "urlencoded" && Array.isArray(body.urlencoded)) {
      draft.bodyType = "form";
      draft.formFields = (body.urlencoded as unknown[])
        .filter(isObj)
        .map((f) => kv(asStr(f.key), asStr(f.value), f.disabled !== true));
    } else if (mode === "graphql" && isObj(body.graphql)) {
      draft.bodyType = "graphql";
      draft.body = asStr((body.graphql as Json).query);
      draft.graphqlVariables = asStr((body.graphql as Json).variables);
    } else if (mode === "formdata" || mode === "file") {
      warnings.add(
        "multipart/form-data and file bodies are not supported yet and were skipped.",
      );
    }
  }

  if (isObj(req.auth)) draft.auth = postmanAuth(req.auth);
  if (Array.isArray(item.event) && item.event.length)
    warnings.add(
      "Postman scripts (pm.*) are not compatible with Wire's script API and were skipped.",
    );

  return { ...draft, id: genId(), name, updatedAt: Date.now() };
}

function postmanAuth(auth: Json): AuthConfig {
  const type = asStr(auth.type);
  const fields = (k: string): Record<string, string> => {
    const out: Record<string, string> = {};
    const list = auth[k];
    if (Array.isArray(list))
      list.filter(isObj).forEach((f) => (out[asStr(f.key)] = asStr(f.value)));
    return out;
  };
  if (type === "bearer")
    return { type: "bearer", token: fields("bearer").token ?? "" };
  if (type === "basic") {
    const f = fields("basic");
    return {
      type: "basic",
      username: f.username ?? "",
      password: f.password ?? "",
    };
  }
  if (type === "apikey") {
    const f = fields("apikey");
    return {
      type: "apiKey",
      apiKeyName: f.key ?? "",
      apiKeyValue: f.value ?? "",
      apiKeyLocation: f.in === "query" ? "query" : "header",
    };
  }
  return { type: "none" };
}

// ── OpenAPI / Swagger ───────────────────────────────────────────────────────
function resolveRef(spec: Json, node: unknown, depth = 0): unknown {
  if (depth > 8 || !isObj(node) || typeof node.$ref !== "string") return node;
  const ref = node.$ref;
  if (!ref.startsWith("#/")) return {};
  let cur: unknown = spec;
  for (const part of ref.slice(2).split("/"))
    cur = isObj(cur)
      ? cur[part.replace(/~1/g, "/").replace(/~0/g, "~")]
      : undefined;
  return resolveRef(spec, cur, depth + 1);
}

export function exampleFromSchema(
  spec: Json,
  schemaIn: unknown,
  depth = 0,
): unknown {
  const schema = resolveRef(spec, schemaIn);
  if (!isObj(schema) || depth > 4) return null;
  if ("example" in schema) return schema.example;
  if ("default" in schema) return schema.default;
  if (Array.isArray(schema.enum) && schema.enum.length) return schema.enum[0];
  if (Array.isArray(schema.allOf)) {
    return schema.allOf.reduce<Json>((acc, s) => {
      const ex = exampleFromSchema(spec, s, depth + 1);
      return isObj(ex) ? { ...acc, ...ex } : acc;
    }, {});
  }
  for (const key of ["oneOf", "anyOf"] as const) {
    const list = schema[key];
    if (Array.isArray(list) && list.length)
      return exampleFromSchema(spec, list[0], depth + 1);
  }
  const type = Array.isArray(schema.type) ? schema.type[0] : schema.type;
  switch (type) {
    case "object":
    case undefined: {
      const props = isObj(schema.properties) ? schema.properties : null;
      if (!props) return type === "object" ? {} : null;
      return Object.fromEntries(
        Object.entries(props).map(([k, v]) => [
          k,
          exampleFromSchema(spec, v, depth + 1),
        ]),
      );
    }
    case "array":
      return [exampleFromSchema(spec, schema.items, depth + 1)];
    case "integer":
    case "number":
      return 0;
    case "boolean":
      return false;
    case "string":
      return schema.format === "date-time"
        ? "2024-01-01T00:00:00Z"
        : schema.format === "date"
          ? "2024-01-01"
          : "string";
    default:
      return null;
  }
}

function fromOpenApi(spec: Json): ImportResult {
  const warnings = new Set<string>();
  const info = isObj(spec.info) ? spec.info : {};
  const title = asStr(info.title, "Imported API");

  let baseUrl = "";
  if (Array.isArray(spec.servers) && isObj(spec.servers[0]))
    baseUrl = asStr((spec.servers[0] as Json).url);
  else if (typeof spec.host === "string")
    baseUrl = `${Array.isArray(spec.schemes) ? asStr(spec.schemes[0], "https") : "https"}://${spec.host}${asStr(spec.basePath)}`;
  baseUrl = baseUrl.replace(/\/$/, "");

  const pathVars = new Map<string, string>();
  const entries: CollectionEntry[] = [];
  const paths = spec.paths as Json;

  for (const [path, pathItemRaw] of Object.entries(paths)) {
    const pathItem = resolveRef(spec, pathItemRaw);
    if (!isObj(pathItem)) continue;
    const shared = Array.isArray(pathItem.parameters)
      ? pathItem.parameters
      : [];
    for (const [verb, opRaw] of Object.entries(pathItem)) {
      const method = verb.toUpperCase();
      if (!METHODS.has(method) || !isObj(opRaw)) continue;
      const op = opRaw;
      const draft = emptyDraft();
      draft.method = method as HttpMethod;
      draft.url = `{{baseUrl}}${path.replace(/\{([^}]+)\}/g, "{{$1}}")}`;

      const params = [
        ...shared,
        ...(Array.isArray(op.parameters) ? op.parameters : []),
      ]
        .map((p) => resolveRef(spec, p))
        .filter(isObj);
      for (const p of params) {
        const name = asStr(p.name);
        const schema = isObj(p.schema) ? resolveRef(spec, p.schema) : p;
        const ex =
          p.example ??
          (isObj(schema)
            ? (schema.example ??
              schema.default ??
              (Array.isArray(schema.enum) ? schema.enum[0] : undefined))
            : undefined);
        const value = ex === undefined || ex === null ? "" : String(ex);
        const where = asStr(p.in);
        if (where === "path") pathVars.set(name, value);
        else if (where === "query")
          draft.params.push(kv(name, value, p.required === true));
        else if (
          where === "header" &&
          !/^(authorization|content-type|accept)$/i.test(name)
        )
          draft.headers.push(kv(name, value, p.required === true));
      }

      // OpenAPI 3 requestBody, or Swagger 2 `in: body` parameter
      const rb = resolveRef(spec, op.requestBody);
      const content = isObj(rb) && isObj(rb.content) ? rb.content : null;
      if (content && isObj(content["application/json"])) {
        const media = content["application/json"] as Json;
        const ex = media.example ?? exampleFromSchema(spec, media.schema);
        draft.bodyType = "json";
        draft.body = JSON.stringify(ex, null, 2);
      } else if (
        content &&
        isObj(content["application/x-www-form-urlencoded"])
      ) {
        const schema = resolveRef(
          spec,
          (content["application/x-www-form-urlencoded"] as Json).schema,
        );
        const props =
          isObj(schema) && isObj(schema.properties) ? schema.properties : {};
        draft.bodyType = "form";
        draft.formFields = Object.keys(props).map((k) => kv(k, ""));
      } else if (content) {
        warnings.add(
          `${method} ${path}: request body type is not supported and was skipped.`,
        );
      } else {
        const bodyParam = params.find((p) => p.in === "body");
        if (bodyParam) {
          draft.bodyType = "json";
          draft.body = JSON.stringify(
            exampleFromSchema(spec, bodyParam.schema),
            null,
            2,
          );
        }
      }

      const name =
        asStr(op.summary) || asStr(op.operationId) || `${method} ${path}`;
      entries.push({ ...draft, id: genId(), name, updatedAt: Date.now() });
    }
  }

  const vars = [
    { id: genId(), key: "baseUrl", value: baseUrl, enabled: true },
    ...[...pathVars].map(([k, v]) => ({
      id: genId(),
      key: k,
      value: v,
      enabled: true,
    })),
  ];
  return {
    kind: "openapi",
    collections: [
      { id: genId(), name: title, requestIds: entries.map((e) => e.id) },
    ],
    entries,
    environments: [{ id: genId(), name: title, vars }],
    warnings: [...new Set(warnings)],
  };
}
