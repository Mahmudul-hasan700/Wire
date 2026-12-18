"use client";

import type { AuthConfig, AuthType } from "@/lib/types";

interface AuthEditorProps {
  auth: AuthConfig;
  onChange: (auth: AuthConfig) => void;
}

const AUTH_TYPES: { id: AuthType; label: string }[] = [
  { id: "none", label: "No Auth" },
  { id: "bearer", label: "Bearer Token" },
  { id: "basic", label: "Basic Auth" },
  { id: "apiKey", label: "API Key" },
];

function fieldClass() {
  return "w-full rounded-md border border-border bg-surface-1 px-3 py-2 font-mono text-xs text-fg placeholder:text-fg-dim focus:border-info focus:outline-none";
}

export function AuthEditor({ auth, onChange }: AuthEditorProps) {
  return (
    <div className="w-full max-w-xl space-y-4 py-1">
      <div className="flex gap-1.5">
        {AUTH_TYPES.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onChange({ ...auth, type: t.id })}
            className={`rounded-md border px-2.5 py-1.5 font-mono text-xs transition-colors ${
              auth.type === t.id
                ? "border-info/50 bg-info-dim text-info"
                : "border-border text-fg-muted hover:border-border-strong hover:text-fg"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {auth.type === "none" && (
        <p className="font-mono text-xs text-fg-dim">
          This request will send without an Authorization header.
        </p>
      )}

      {auth.type === "bearer" && (
        <div className="space-y-1.5">
          <label className="font-mono text-[11px] uppercase tracking-wider text-fg-dim">
            Token
          </label>
          <input
            type="text"
            value={auth.token ?? ""}
            onChange={(e) => onChange({ ...auth, token: e.target.value })}
            placeholder="eyJhbGciOiJIUzI1NiIs..."
            className={fieldClass()}
          />
        </div>
      )}

      {auth.type === "basic" && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="font-mono text-[11px] uppercase tracking-wider text-fg-dim">
              Username
            </label>
            <input
              type="text"
              value={auth.username ?? ""}
              onChange={(e) => onChange({ ...auth, username: e.target.value })}
              className={fieldClass()}
            />
          </div>
          <div className="space-y-1.5">
            <label className="font-mono text-[11px] uppercase tracking-wider text-fg-dim">
              Password
            </label>
            <input
              type="password"
              value={auth.password ?? ""}
              onChange={(e) => onChange({ ...auth, password: e.target.value })}
              className={fieldClass()}
            />
          </div>
        </div>
      )}

      {auth.type === "apiKey" && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="font-mono text-[11px] uppercase tracking-wider text-fg-dim">
                Key name
              </label>
              <input
                type="text"
                value={auth.apiKeyName ?? ""}
                onChange={(e) =>
                  onChange({ ...auth, apiKeyName: e.target.value })
                }
                placeholder="x-api-key"
                className={fieldClass()}
              />
            </div>
            <div className="space-y-1.5">
              <label className="font-mono text-[11px] uppercase tracking-wider text-fg-dim">
                Value
              </label>
              <input
                type="text"
                value={auth.apiKeyValue ?? ""}
                onChange={(e) =>
                  onChange({ ...auth, apiKeyValue: e.target.value })
                }
                className={fieldClass()}
              />
            </div>
          </div>
          <div className="flex gap-1.5">
            {(["header", "query"] as const).map((loc) => (
              <button
                key={loc}
                type="button"
                onClick={() => onChange({ ...auth, apiKeyLocation: loc })}
                className={`rounded-md border px-2.5 py-1 font-mono text-xs ${
                  auth.apiKeyLocation === loc
                    ? "border-info/50 bg-info-dim text-info"
                    : "border-border text-fg-muted"
                }`}
              >
                Add to {loc}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
