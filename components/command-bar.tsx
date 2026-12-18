"use client";

import { CornerDownLeft, Loader2, X } from "lucide-react";
import { MethodChip } from "./method-chip";
import type { HttpMethod } from "@/lib/types";

interface CommandBarProps {
  method: HttpMethod;
  url: string;
  loading: boolean;
  onMethodChange: (m: HttpMethod) => void;
  onUrlChange: (url: string) => void;
  onSend: () => void;
  onCancel?: () => void;
}

export function CommandBar({
  method,
  url,
  loading,
  onMethodChange,
  onUrlChange,
  onSend,
  onCancel,
}: CommandBarProps) {
  return (
    <div className="rounded-lg border border-border bg-surface-1">
      <div className="flex flex-col gap-2 p-2.5 min-[560px]:flex-row min-[560px]:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-2 rounded-md border border-border-strong bg-bg px-2.5 py-1.5">
          <span className="shrink-0 font-mono text-sm font-bold text-fg-dim select-none">
            $
          </span>
          <MethodChip method={method} onChange={onMethodChange} />
          <span className="shrink-0 font-mono text-sm text-fg-dim select-none">
            /
          </span>
          <input
            type="text"
            value={url}
            onChange={(e) => onUrlChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") onSend();
            }}
            placeholder="https://api.example.com/v1/resource"
            spellCheck={false}
            aria-label="Request URL"
            className="min-w-0 flex-1 bg-transparent font-mono text-sm text-fg placeholder:text-fg-dim focus:outline-none"
          />
          <span
            aria-hidden="true"
            className="h-4 w-[2px] shrink-0 animate-blink bg-success"
          />
        </div>

        {loading ? (
          <button
            type="button"
            onClick={onCancel}
            className="flex shrink-0 items-center justify-center gap-2 rounded-md border border-error/40 bg-error-dim px-4 py-2 font-mono text-sm font-semibold text-error transition-colors hover:bg-error/20 min-[560px]:w-auto"
          >
            <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2.5} />
            Cancel
            <X className="h-4 w-4" strokeWidth={2.5} />
          </button>
        ) : (
          <button
            type="button"
            onClick={onSend}
            className="flex shrink-0 items-center justify-center gap-2 rounded-md border border-success/40 bg-success-dim px-4 py-2 font-mono text-sm font-semibold text-success transition-colors hover:bg-success/20 disabled:cursor-not-allowed disabled:opacity-60 min-[560px]:w-auto"
          >
            Send
            <CornerDownLeft className="h-4 w-4" strokeWidth={2.5} />
          </button>
        )}
      </div>
    </div>
  );
}
