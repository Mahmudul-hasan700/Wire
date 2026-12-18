"use client";

import type { RequestDraft } from "@/lib/types";

interface SettingsEditorProps {
  draft: RequestDraft;
  localMode: boolean;
  onChange: (patch: Partial<RequestDraft>) => void;
}

function Toggle({
  checked,
  disabled,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint: string;
}) {
  return (
    <label
      className={`flex items-start gap-2.5 rounded-md border border-border px-3 py-2.5 ${disabled ? "opacity-50" : "cursor-pointer hover:bg-surface-2"}`}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-3.5 w-3.5 accent-success"
      />
      <span>
        <span className="block font-mono text-xs text-fg">{label}</span>
        <span className="mt-0.5 block font-mono text-[11px] text-fg-dim">
          {hint}
        </span>
      </span>
    </label>
  );
}

export function SettingsEditor({
  draft,
  localMode,
  onChange,
}: SettingsEditorProps) {
  return (
    <div className="space-y-2.5 py-1">
      <Toggle
        checked={draft.followRedirects}
        onChange={(v) => onChange({ followRedirects: v })}
        label="Follow redirects"
        hint="Follow 3xx responses (up to 10 hops). Turn off to inspect the redirect response itself."
      />
      <Toggle
        checked={draft.insecureTls}
        disabled={!localMode}
        onChange={(v) => onChange({ insecureTls: v })}
        label="Skip TLS certificate verification"
        hint={
          localMode
            ? "Accept self-signed or expired certificates, e.g. for https://localhost dev servers."
            : "Only available when Wire runs in local mode (WIRE_LOCAL_MODE=1)."
        }
      />
    </div>
  );
}
