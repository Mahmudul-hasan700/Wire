export function genId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

export function statusTone(
  status: number | null,
): "success" | "redirect" | "error" | "neutral" {
  if (status === null) return "error";
  if (status >= 200 && status < 300) return "success";
  if (status >= 300 && status < 400) return "redirect";
  if (status >= 400) return "error";
  return "neutral";
}

export const statusToneClasses: Record<
  "success" | "redirect" | "error" | "neutral",
  { text: string; bg: string; border: string }
> = {
  success: {
    text: "text-success",
    bg: "bg-success-dim",
    border: "border-success/40",
  },
  redirect: {
    text: "text-redirect",
    bg: "bg-redirect-dim",
    border: "border-redirect/40",
  },
  error: {
    text: "text-error",
    bg: "bg-error-dim",
    border: "border-error/40",
  },
  neutral: {
    text: "text-fg-muted",
    bg: "bg-surface-3",
    border: "border-border-strong",
  },
};

export const methodClasses: Record<string, string> = {
  GET: "text-method-get border-method-get/40 bg-method-get/10",
  POST: "text-method-post border-method-post/40 bg-method-post/10",
  PUT: "text-method-put border-method-put/40 bg-method-put/10",
  PATCH: "text-method-patch border-method-patch/40 bg-method-patch/10",
  DELETE: "text-method-delete border-method-delete/40 bg-method-delete/10",
  HEAD: "text-method-head border-method-head/40 bg-method-head/10",
  OPTIONS: "text-method-head border-method-head/40 bg-method-head/10",
};

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatMs(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

export function formatRelativeTime(ts: number): string {
  const diff = Date.now() - ts;
  const sec = Math.floor(diff / 1000);
  if (sec < 5) return "just now";
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  return `${day}d ago`;
}

function randomBytes(n: number): Uint8Array {
  const out = new Uint8Array(n);
  if (typeof crypto !== "undefined" && crypto.getRandomValues)
    crypto.getRandomValues(out);
  else for (let i = 0; i < n; i++) out[i] = Math.floor(Math.random() * 256);
  return out;
}

export function uuidv4(): string {
  const b = randomBytes(16);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Built-in dynamic variables, usable as {{$uuid}} etc. Fresh value on every use. */
export const DYNAMIC_VARIABLES = [
  "$uuid",
  "$timestamp",
  "$isoTimestamp",
  "$randomInt",
  "$randomString",
  "$randomEmail",
] as const;

export function dynamicValue(name: string): string | undefined {
  switch (name) {
    case "$uuid":
      return uuidv4();
    case "$timestamp":
      return String(Math.floor(Date.now() / 1000));
    case "$isoTimestamp":
      return new Date().toISOString();
    case "$randomInt":
      return String(
        Math.floor((randomBytes(2)[0] * 256 + randomBytes(2)[1]) % 1000),
      );
    case "$randomString":
      return Array.from(
        randomBytes(8),
        (x) => "abcdefghijklmnopqrstuvwxyz0123456789"[x % 36],
      ).join("");
    case "$randomEmail":
      return `${Array.from(randomBytes(8), (x) => "abcdefghijklmnopqrstuvwxyz"[x % 26]).join("")}@example.test`;
    default:
      return undefined;
  }
}

/**
 * Replaces {{var_name}} tokens using enabled environment variables, and
 * {{$uuid}}-style dynamic variables. Unknown tokens pass through untouched.
 */
export function interpolateEnvVars(
  text: string,
  vars: { key: string; value: string; enabled: boolean }[],
): string {
  if (!text) return text;
  return text.replace(/\{\{\s*([\w.$-]+)\s*\}\}/g, (match, name: string) => {
    const found = vars.find((v) => v.enabled && v.key === name);
    if (found) return found.value;
    if (name.startsWith("$")) return dynamicValue(name) ?? match;
    return match;
  });
}

export function tryFormatJson(text: string): {
  formatted: string;
  isJson: boolean;
} {
  try {
    const parsed = JSON.parse(text);
    return { formatted: JSON.stringify(parsed, null, 2), isJson: true };
  } catch {
    return { formatted: text, isJson: false };
  }
}
