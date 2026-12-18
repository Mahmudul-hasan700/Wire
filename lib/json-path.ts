/**
 * Minimal JSONPath: $, .key, ['key'], [0], [*], .*, and recursive descent ..key.
 * Returns the matched values, or throws on a syntax error.
 */
type Step =
  | { kind: "key"; key: string }
  | { kind: "index"; index: number }
  | { kind: "wild" }
  | { kind: "deep"; key: string };

function parse(path: string): Step[] {
  let p = path.trim();
  if (!p.startsWith("$")) p = "$." + p;
  const steps: Step[] = [];
  let i = 1;
  while (i < p.length) {
    if (p.startsWith("..", i)) {
      i += 2;
      const m = /^[\w$-]+/.exec(p.slice(i));
      if (!m) throw new Error("Expected a key after '..'");
      steps.push({ kind: "deep", key: m[0] });
      i += m[0].length;
    } else if (p[i] === ".") {
      i++;
      if (p[i] === "*") {
        steps.push({ kind: "wild" });
        i++;
      } else {
        const m = /^[\w$-]+/.exec(p.slice(i));
        if (!m) throw new Error(`Unexpected character at ${i}`);
        steps.push({ kind: "key", key: m[0] });
        i += m[0].length;
      }
    } else if (p[i] === "[") {
      const end = p.indexOf("]", i);
      if (end === -1) throw new Error("Missing ']'");
      const inner = p.slice(i + 1, end).trim();
      if (inner === "*") steps.push({ kind: "wild" });
      else if (/^-?\d+$/.test(inner))
        steps.push({ kind: "index", index: Number(inner) });
      else if (/^(['"]).*\1$/.test(inner))
        steps.push({ kind: "key", key: inner.slice(1, -1) });
      else throw new Error(`Unsupported selector [${inner}]`);
      i = end + 1;
    } else {
      throw new Error(`Unexpected character '${p[i]}' at ${i}`);
    }
  }
  return steps;
}

function descend(value: unknown, key: string, out: unknown[]) {
  if (value === null || typeof value !== "object") return;
  if (!Array.isArray(value) && key in (value as object))
    out.push((value as Record<string, unknown>)[key]);
  for (const child of Array.isArray(value)
    ? value
    : Object.values(value as object))
    descend(child, key, out);
}

export function queryJsonPath(root: unknown, path: string): unknown[] {
  let current: unknown[] = [root];
  for (const step of parse(path)) {
    const next: unknown[] = [];
    for (const v of current) {
      if (step.kind === "key") {
        if (
          v !== null &&
          typeof v === "object" &&
          !Array.isArray(v) &&
          step.key in (v as object)
        )
          next.push((v as Record<string, unknown>)[step.key]);
      } else if (step.kind === "index") {
        if (Array.isArray(v)) {
          const idx = step.index < 0 ? v.length + step.index : step.index;
          if (idx >= 0 && idx < v.length) next.push(v[idx]);
        }
      } else if (step.kind === "wild") {
        if (Array.isArray(v)) next.push(...v);
        else if (v !== null && typeof v === "object")
          next.push(...Object.values(v as object));
      } else {
        descend(v, step.key, next);
      }
    }
    current = next;
  }
  return current;
}
