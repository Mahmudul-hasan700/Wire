import type { AuthConfig, HttpMethod, KeyValuePair } from "./types";
import { genId } from "./utils";

export interface ParsedCurlRequest {
  method: HttpMethod;
  url: string;
  params: KeyValuePair[];
  headers: KeyValuePair[];
  body: string;
  bodyType: "json" | "text" | "none";
  auth: AuthConfig;
}

export interface CurlParseResult {
  request: ParsedCurlRequest;
  /** Non-fatal notices — flags dropped/unsupported by Wire's model (e.g. --compressed, cookie jars, form uploads). */
  warnings: string[];
  /** Number of literal values swapped for {{var}} references from the active environment. */
  envVarsMatched: number;
}

interface EnvVarLike {
  key: string;
  value: string;
  enabled: boolean;
}

/**
 * Replaces any header/param/body-JSON-string value that exactly matches an
 * enabled environment variable's value with a {{var}} reference, so a
 * command copied from devtools with a live token in it imports already
 * wired to the environment instead of hardcoding the secret into the draft.
 * Only matches non-trivial values (3+ chars) to avoid false positives on
 * short incidental matches like "1" or "on".
 */
function substituteEnvVars(
  request: ParsedCurlRequest,
  envVars: EnvVarLike[],
): { request: ParsedCurlRequest; count: number } {
  const candidates = envVars.filter(
    (v) => v.enabled && v.value && v.value.length >= 3,
  );
  if (candidates.length === 0) return { request, count: 0 };

  let count = 0;
  function sub(value: string): string {
    const match = candidates.find((v) => v.value === value);
    if (!match) return value;
    count++;
    return `{{${match.key}}}`;
  }

  const params = request.params.map((p) => ({ ...p, value: sub(p.value) }));
  const headers = request.headers.map((h) => ({ ...h, value: sub(h.value) }));

  let body = request.body;
  if (request.bodyType === "json" && body) {
    try {
      const parsed = JSON.parse(body);
      const replaced = replaceJsonStringValues(parsed, sub);
      body = JSON.stringify(replaced, null, 2);
    } catch {
      // leave body as-is if it somehow doesn't parse
    }
  } else if (body) {
    body = sub(body);
  }

  const auth: AuthConfig = {
    ...request.auth,
    token: request.auth.token ? sub(request.auth.token) : request.auth.token,
    username: request.auth.username
      ? sub(request.auth.username)
      : request.auth.username,
    password: request.auth.password
      ? sub(request.auth.password)
      : request.auth.password,
    apiKeyValue: request.auth.apiKeyValue
      ? sub(request.auth.apiKeyValue)
      : request.auth.apiKeyValue,
  };

  return { request: { ...request, params, headers, body, auth }, count };
}

function replaceJsonStringValues(
  value: unknown,
  sub: (s: string) => string,
): unknown {
  if (typeof value === "string") return sub(value);
  if (Array.isArray(value))
    return value.map((v) => replaceJsonStringValues(v, sub));
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [
        k,
        replaceJsonStringValues(v, sub),
      ]),
    );
  }
  return value;
}

export class CurlParseError extends Error {}

const VALID_METHODS = new Set<HttpMethod>([
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
]);

/**
 * Tokenizes a shell-style command line: handles single quotes (no escapes,
 * per POSIX), double quotes (backslash escapes `\\`, `\"`, `` \` ``, `$`),
 * bare backslash escapes outside quotes, and bash's `$'...'` ANSI-C quoting
 * (`\n`, `\t`, etc). Also collapses `\` + newline line continuations before
 * tokenizing, since that's how curl commands are usually copy-pasted from
 * devtools or terminals.
 */
function tokenize(input: string): string[] {
  // Line continuations: backslash immediately followed by a newline (with
  // optional trailing whitespace before the newline) joins to the next line.
  const joined = input.replace(/\\\r?\n\s*/g, " ");

  const tokens: string[] = [];
  let current = "";
  let hasToken = false;
  let i = 0;
  const n = joined.length;

  function isSpace(ch: string) {
    return ch === " " || ch === "\t" || ch === "\n" || ch === "\r";
  }

  while (i < n) {
    const ch = joined[i];

    if (isSpace(ch)) {
      if (hasToken) {
        tokens.push(current);
        current = "";
        hasToken = false;
      }
      i++;
      continue;
    }

    hasToken = true;

    if (ch === "'") {
      // POSIX single quotes: everything literal until the next '.
      const end = joined.indexOf("'", i + 1);
      if (end === -1) {
        current += joined.slice(i + 1);
        i = n;
      } else {
        current += joined.slice(i + 1, end);
        i = end + 1;
      }
      continue;
    }

    if (ch === '"') {
      let j = i + 1;
      let buf = "";
      while (j < n && joined[j] !== '"') {
        if (joined[j] === "\\" && j + 1 < n && /["\\$`]/.test(joined[j + 1])) {
          buf += joined[j + 1];
          j += 2;
        } else {
          buf += joined[j];
          j++;
        }
      }
      current += buf;
      i = j + 1;
      continue;
    }

    // bash ANSI-C quoting: $'...'
    if (ch === "$" && joined[i + 1] === "'") {
      let j = i + 2;
      let buf = "";
      while (j < n && joined[j] !== "'") {
        if (joined[j] === "\\" && j + 1 < n) {
          const esc = joined[j + 1];
          const map: Record<string, string> = {
            n: "\n",
            t: "\t",
            r: "\r",
            "\\": "\\",
            "'": "'",
          };
          buf += map[esc] ?? esc;
          j += 2;
        } else {
          buf += joined[j];
          j++;
        }
      }
      current += buf;
      i = j + 1;
      continue;
    }

    if (ch === "\\" && i + 1 < n) {
      current += joined[i + 1];
      i += 2;
      continue;
    }

    current += ch;
    i++;
  }

  if (hasToken) tokens.push(current);
  return tokens;
}

function newPair(key: string, value: string, enabled = true): KeyValuePair {
  return { id: genId(), key, value, enabled };
}

function looksLikeJson(body: string): boolean {
  const trimmed = body.trim();
  if (!trimmed) return false;
  if (!(trimmed.startsWith("{") || trimmed.startsWith("["))) return false;
  try {
    JSON.parse(trimmed);
    return true;
  } catch {
    return false;
  }
}

/**
 * Parses a `curl ...` command string into a Wire request draft. Supports the
 * flags people actually paste from browser devtools ("Copy as cURL") and
 * common manual usage: -X/--request, -H/--header, -d/--data/--data-raw/
 * --data-binary/--data-urlencode, -u/--user, -b/--cookie, -G/--get,
 * --url, -k/--insecure (ignored, noted), -A/--user-agent, -e/--referer,
 * -L/--location (ignored — the proxy already follows redirects).
 */
export function parseCurlCommand(
  input: string,
  envVars: EnvVarLike[] = [],
): CurlParseResult {
  const trimmedInput = input.trim();
  if (!trimmedInput) {
    throw new CurlParseError("Paste a curl command first.");
  }

  // Strip a leading "curl" if present, so "curl https://..." and bare
  // "https://... -H ..." both work — but require *some* curl-shaped input.
  let tokens = tokenize(trimmedInput);
  if (tokens[0] && /^curl(\.exe)?$/i.test(tokens[0])) {
    tokens = tokens.slice(1);
  } else if (!trimmedInput.toLowerCase().startsWith("curl")) {
    throw new CurlParseError(
      'This doesn\'t look like a curl command — it should start with "curl".',
    );
  }

  const warnings: string[] = [];
  const headers: KeyValuePair[] = [];
  const dataParts: string[] = [];
  let dataUsesUrlencode = false;
  let explicitMethod: HttpMethod | null = null;
  let url = "";
  let auth: AuthConfig = { type: "none", apiKeyLocation: "header" };
  let forceGet = false;
  let userAgent: string | null = null;
  let referer: string | null = null;

  const takesValue = new Set([
    "-X",
    "--request",
    "-H",
    "--header",
    "-d",
    "--data",
    "--data-raw",
    "--data-binary",
    "--data-ascii",
    "--data-urlencode",
    "-u",
    "--user",
    "-b",
    "--cookie",
    "-A",
    "--user-agent",
    "-e",
    "--referer",
    "--url",
    "-F",
    "--form",
    "-o",
    "--output",
    "--connect-timeout",
    "-m",
    "--max-time",
    "-x",
    "--proxy",
    "--cacert",
    "--cert",
    "--key",
    "-w",
    "--write-out",
  ]);

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];

    if (!tok.startsWith("-")) {
      // First bare (non-flag) token is the URL. Later bare tokens are rare
      // but we keep the first one found and ignore the rest rather than
      // erroring, since some pasted commands include stray positional args.
      if (!url) url = tok;
      continue;
    }

    const needsValue = takesValue.has(tok);
    const value = needsValue ? tokens[i + 1] : undefined;
    if (needsValue) i++;

    switch (tok) {
      case "-X":
      case "--request": {
        const m = (value ?? "").toUpperCase();
        if (VALID_METHODS.has(m as HttpMethod)) {
          explicitMethod = m as HttpMethod;
        } else if (value) {
          warnings.push(
            `Method "${value}" isn't supported by Wire — defaulted based on body/flags instead.`,
          );
        }
        break;
      }
      case "-H":
      case "--header": {
        if (!value) break;
        const idx = value.indexOf(":");
        if (idx === -1) {
          headers.push(newPair(value.trim(), ""));
        } else {
          const key = value.slice(0, idx).trim();
          const val = value.slice(idx + 1).trim();
          headers.push(newPair(key, val));
        }
        break;
      }
      case "-d":
      case "--data":
      case "--data-raw":
      case "--data-binary":
      case "--data-ascii":
        if (value !== undefined) dataParts.push(value);
        break;
      case "--data-urlencode":
        if (value !== undefined) {
          dataUsesUrlencode = true;
          dataParts.push(value);
        }
        break;
      case "-u":
      case "--user": {
        if (!value) break;
        const idx = value.indexOf(":");
        auth = {
          type: "basic",
          username: idx === -1 ? value : value.slice(0, idx),
          password: idx === -1 ? "" : value.slice(idx + 1),
          apiKeyLocation: "header",
        };
        break;
      }
      case "-b":
      case "--cookie":
        if (value) headers.push(newPair("Cookie", value));
        break;
      case "-A":
      case "--user-agent":
        userAgent = value ?? null;
        break;
      case "-e":
      case "--referer":
        referer = value ?? null;
        break;
      case "--url":
        if (value) url = value;
        break;
      case "-G":
      case "--get":
        forceGet = true;
        break;
      case "-I":
      case "--head":
        explicitMethod = explicitMethod ?? ("GET" as HttpMethod);
        warnings.push(
          "curl's -I/--head sends a HEAD request — Wire doesn't support HEAD, imported as GET instead.",
        );
        break;
      case "-F":
      case "--form":
        warnings.push(
          "Multipart form fields (-F) aren't supported by Wire's body editor — add them manually if needed.",
        );
        break;
      case "-k":
      case "--insecure":
        warnings.push(
          "--insecure (skip TLS verification) has no equivalent in Wire and was ignored.",
        );
        break;
      case "-L":
      case "--location":
        // Wire's proxy already follows redirects — nothing to do.
        break;
      case "--compressed":
        // fetch handles this automatically — nothing to do.
        break;
      case "-s":
      case "--silent":
      case "-v":
      case "--verbose":
      case "-i":
      case "--include":
      case "-#":
      case "--progress-bar":
      case "-4":
      case "--ipv4":
      case "-6":
      case "--ipv6":
        break; // no-ops for Wire's purposes
      case "-o":
      case "--output":
      case "-x":
      case "--proxy":
      case "--cacert":
      case "--cert":
      case "--key":
      case "--connect-timeout":
      case "-m":
      case "--max-time":
      case "-w":
      case "--write-out":
        warnings.push(
          `"${tok}" isn't applicable in the browser and was ignored.`,
        );
        break;
      default:
        if (needsValue) {
          warnings.push(`Unrecognized flag "${tok}" was ignored.`);
        }
        break;
    }
  }

  if (!url) {
    throw new CurlParseError("No URL found in that curl command.");
  }

  // curl accepts URLs without a scheme; default to https like curl itself
  // does for bare hostnames (curl actually defaults to http, but https is
  // the safer default for a paste-and-send tool).
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(url)) {
    url = `https://${url}`;
  }

  if (userAgent) headers.push(newPair("User-Agent", userAgent));
  if (referer) headers.push(newPair("Referer", referer));

  const combinedData = dataUsesUrlencode
    ? dataParts
        .map((p) => (p.includes("=") ? p : encodeURIComponent(p)))
        .join("&")
    : dataParts.join("&");

  let method: HttpMethod = explicitMethod ?? (combinedData ? "POST" : "GET");
  let body = "";
  let bodyType: "json" | "text" | "none" = "none";
  const params: KeyValuePair[] = [];

  if (combinedData) {
    if (forceGet) {
      // -G moves the data onto the URL as query params instead of a body.
      method = explicitMethod ?? "GET";
      try {
        const u = new URL(url);
        new URLSearchParams(combinedData).forEach((v, k) =>
          u.searchParams.set(k, v),
        );
        url = u.toString();
      } catch {
        const sep = url.includes("?") ? "&" : "?";
        url = `${url}${sep}${combinedData}`;
      }
    } else {
      body = combinedData;
      bodyType = looksLikeJson(combinedData) ? "json" : "text";
      if (method === "GET") {
        // curl silently promotes GET to POST when -d is present (unless -G).
        method = "POST";
      }
    }
  }

  // Split query params out of the URL into Wire's params table, and keep
  // the base URL clean — mirrors how send-request/curl-export treat params.
  let baseUrl = url;
  try {
    const u = new URL(url);
    u.searchParams.forEach((v, k) => params.push(newPair(k, v)));
    u.search = "";
    baseUrl = u.toString();
  } catch {
    warnings.push(
      "Couldn't fully parse the URL — double-check it before sending.",
    );
  }

  // Detect a bearer token passed as a raw header so it round-trips through
  // Wire's dedicated Auth tab instead of sitting in the headers table twice.
  const authHeaderIdx = headers.findIndex(
    (h) => h.key.toLowerCase() === "authorization",
  );
  if (auth.type === "none" && authHeaderIdx !== -1) {
    const val = headers[authHeaderIdx].value;
    const bearerMatch = /^Bearer\s+(.+)$/i.exec(val.trim());
    if (bearerMatch) {
      auth = {
        type: "bearer",
        token: bearerMatch[1],
        apiKeyLocation: "header",
      };
      headers.splice(authHeaderIdx, 1);
    } else {
      const basicMatch = /^Basic\s+(.+)$/i.exec(val.trim());
      if (basicMatch) {
        try {
          const decoded = atob(basicMatch[1].trim());
          const idx = decoded.indexOf(":");
          auth = {
            type: "basic",
            username: idx === -1 ? decoded : decoded.slice(0, idx),
            password: idx === -1 ? "" : decoded.slice(idx + 1),
            apiKeyLocation: "header",
          };
          headers.splice(authHeaderIdx, 1);
        } catch {
          // Not valid base64 — leave it as a plain header.
        }
      }
    }
  }

  // If body is JSON and there's a matching Content-Type header, drop the
  // header since Wire derives it automatically from bodyType — avoids a
  // duplicate/conflicting header appearing in both places after import.
  if (bodyType === "json") {
    const ctIdx = headers.findIndex(
      (h) => h.key.toLowerCase() === "content-type",
    );
    if (ctIdx !== -1 && /application\/json/i.test(headers[ctIdx].value)) {
      headers.splice(ctIdx, 1);
    }
  }

  if (!VALID_METHODS.has(method)) {
    warnings.push(
      `Method "${method}" isn't supported by Wire — imported as GET instead.`,
    );
    method = "GET";
  }

  const built: ParsedCurlRequest = {
    method,
    url: baseUrl,
    params,
    headers,
    body,
    bodyType,
    auth,
  };
  const { request, count } = substituteEnvVars(built, envVars);

  return { request, warnings, envVarsMatched: count };
}
