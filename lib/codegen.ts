import { buildRequest, type BuiltRequest } from "./send-request";
import type { RequestDraft } from "./types";

export type CodegenLang = "curl" | "fetch" | "axios" | "python" | "go";

export const CODEGEN_LANGS: { id: CodegenLang; label: string }[] = [
  { id: "curl", label: "cURL" },
  { id: "fetch", label: "fetch" },
  { id: "axios", label: "axios" },
  { id: "python", label: "Python" },
  { id: "go", label: "Go" },
];

type EnvVarLike = { key: string; value: string; enabled: boolean };

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function tryJson(text: string | null): unknown | undefined {
  if (text === null) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function isJsonBody(b: BuiltRequest): boolean {
  const ct =
    Object.entries(b.headers).find(
      ([k]) => k.toLowerCase() === "content-type",
    )?.[1] ?? "";
  return /json/i.test(ct) && tryJson(b.body) !== undefined;
}

function indent(text: string, pad: string): string {
  return text
    .split("\n")
    .map((l, i) => (i === 0 ? l : pad + l))
    .join("\n");
}

function curl(b: BuiltRequest, d: RequestDraft): string {
  const lines = [`curl -X ${b.method} ${shellQuote(b.url)}`];
  if (d.followRedirects) lines.push("-L");
  if (d.insecureTls) lines.push("-k");
  Object.entries(b.headers).forEach(([k, v]) =>
    lines.push(`-H ${shellQuote(`${k}: ${v}`)}`),
  );
  if (b.body !== null) lines.push(`--data-raw ${shellQuote(b.body)}`);
  return lines.join(" \\\n  ");
}

function fetchCode(b: BuiltRequest): string {
  const opts: string[] = [`  method: ${JSON.stringify(b.method)},`];
  if (Object.keys(b.headers).length)
    opts.push(
      `  headers: ${indent(JSON.stringify(b.headers, null, 2), "  ")},`,
    );
  if (b.body !== null) {
    opts.push(
      isJsonBody(b)
        ? `  body: JSON.stringify(${indent(JSON.stringify(tryJson(b.body), null, 2), "  ")}),`
        : `  body: ${JSON.stringify(b.body)},`,
    );
  }
  return `const response = await fetch(${JSON.stringify(b.url)}, {\n${opts.join("\n")}\n});\n\nconsole.log(response.status);\nconsole.log(await response.text());`;
}

function axiosCode(b: BuiltRequest, d: RequestDraft): string {
  const opts: string[] = [
    `  method: ${JSON.stringify(b.method.toLowerCase())},`,
    `  url: ${JSON.stringify(b.url)},`,
  ];
  if (Object.keys(b.headers).length)
    opts.push(
      `  headers: ${indent(JSON.stringify(b.headers, null, 2), "  ")},`,
    );
  if (b.body !== null) {
    opts.push(
      isJsonBody(b)
        ? `  data: ${indent(JSON.stringify(tryJson(b.body), null, 2), "  ")},`
        : `  data: ${JSON.stringify(b.body)},`,
    );
  }
  if (!d.followRedirects)
    opts.push("  maxRedirects: 0,", "  validateStatus: () => true,");
  return `import axios from "axios";\n\nconst response = await axios({\n${opts.join("\n")}\n});\n\nconsole.log(response.status);\nconsole.log(response.data);`;
}

function pythonCode(b: BuiltRequest, d: RequestDraft): string {
  const args: string[] = [
    `    ${JSON.stringify(b.method)},`,
    `    ${JSON.stringify(b.url)},`,
  ];
  if (Object.keys(b.headers).length)
    args.push(
      `    headers=${indent(JSON.stringify(b.headers, null, 4), "    ")},`,
    );
  if (b.body !== null) args.push(`    data=${JSON.stringify(b.body)},`);
  if (!d.followRedirects) args.push("    allow_redirects=False,");
  if (d.insecureTls) args.push("    verify=False,");
  return `import requests\n\nresponse = requests.request(\n${args.join("\n")}\n)\n\nprint(response.status_code)\nprint(response.text)`;
}

function goCode(b: BuiltRequest): string {
  const hasBody = b.body !== null;
  const headerLines = Object.entries(b.headers).map(
    ([k, v]) => `\treq.Header.Set(${JSON.stringify(k)}, ${JSON.stringify(v)})`,
  );
  return `package main

import (
\t"fmt"
\t"io"
\t"net/http"${hasBody ? '\n\t"strings"' : ""}
)

func main() {
\treq, err := http.NewRequest(${JSON.stringify(b.method)}, ${JSON.stringify(b.url)}, ${hasBody ? `strings.NewReader(${JSON.stringify(b.body)})` : "nil"})
\tif err != nil {
\t\tpanic(err)
\t}
${headerLines.join("\n")}${headerLines.length ? "\n" : ""}
\tres, err := http.DefaultClient.Do(req)
\tif err != nil {
\t\tpanic(err)
\t}
\tdefer res.Body.Close()

\tbody, _ := io.ReadAll(res.Body)
\tfmt.Println(res.StatusCode)
\tfmt.Println(string(body))
}`;
}

/** Generates a code snippet for the draft with environment variables resolved. */
export function generateCode(
  lang: CodegenLang,
  draft: RequestDraft,
  envVars: EnvVarLike[] = [],
): string {
  const built = buildRequest(draft, envVars);
  switch (lang) {
    case "curl":
      return curl(built, draft);
    case "fetch":
      return fetchCode(built);
    case "axios":
      return axiosCode(built, draft);
    case "python":
      return pythonCode(built, draft);
    case "go":
      return goCode(built);
  }
}
