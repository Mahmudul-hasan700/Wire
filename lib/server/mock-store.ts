import type { MockRule } from "@/lib/types";

const g = globalThis as unknown as { __wireMocks?: MockRule[] };

export function getMocks(): MockRule[] {
  return (g.__wireMocks ??= []);
}

export function setMocks(rules: MockRule[]) {
  g.__wireMocks = rules;
}

/** Matches "/users/:id" style patterns (exact segment count) and a trailing "*" wildcard. */
export function matchPath(pattern: string, path: string): boolean {
  const norm = (p: string) =>
    ("/" + p.replace(/^\/+|\/+$/g, "")).replace(/\/{2,}/g, "/");
  const a = norm(pattern).split("/");
  const b = norm(path).split("/");
  for (let i = 0; i < a.length; i++) {
    if (a[i] === "*" && i === a.length - 1) return true;
    if (i >= b.length) return false;
    if (a[i].startsWith(":")) continue;
    if (a[i] !== b[i]) return false;
  }
  return a.length === b.length;
}
