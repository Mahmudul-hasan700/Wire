"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ClipboardPaste, Download, X } from "lucide-react";
import {
  parseCurlCommand,
  CurlParseError,
  type CurlParseResult,
  type ParsedCurlRequest,
} from "@/lib/curl-import";
import { methodClasses } from "@/lib/utils";
import type { EnvVar } from "@/lib/types";

interface CurlImportDialogProps {
  open: boolean;
  /** Enabled vars from the active environment, used to detect and reuse {{var}} references on import. */
  envVars?: EnvVar[];
  onImport: (request: ParsedCurlRequest) => void;
  onClose: () => void;
}

/**
 * Rendered with a fresh `key` each time it's opened (same pattern as
 * SaveRequestDialog), so local state resets on open without an effect.
 */
export function CurlImportDialog({
  open,
  envVars = [],
  onImport,
  onClose,
}: CurlImportDialogProps) {
  const [raw, setRaw] = useState("");
  const [clipboardError, setClipboardError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  // Derived from `raw` on every render rather than effect+setState — the
  // parse is cheap (plain string parsing, no I/O) so there's no need to
  // stage it through its own state and risk a stale-preview render.
  const { preview, error } = useMemo<{
    preview: CurlParseResult | null;
    error: string | null;
  }>(() => {
    if (!raw.trim()) return { preview: null, error: null };
    try {
      return { preview: parseCurlCommand(raw, envVars), error: null };
    } catch (e) {
      return {
        preview: null,
        error:
          e instanceof CurlParseError
            ? e.message
            : "Couldn't parse that as a curl command.",
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raw]);

  if (!open) return null;

  async function handlePasteFromClipboard() {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setRaw(text);
        setClipboardError(null);
      }
    } catch {
      setClipboardError(
        "Couldn't read the clipboard — paste manually instead.",
      );
    }
  }

  function submit() {
    if (!preview) return;
    onImport(preview.request);
  }

  const enabledParamsCount = preview?.request.params.length ?? 0;
  const enabledHeadersCount = preview?.request.headers.length ?? 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="curl-import-title"
        className="relative flex max-h-[85vh] w-full max-w-lg flex-col rounded-lg border border-border-strong bg-surface-2 p-4 shadow-2xl shadow-black/60"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2
            id="curl-import-title"
            className="flex items-center gap-2 font-mono text-sm font-semibold text-fg"
          >
            <Download className="h-4 w-4 text-info" />
            Import cURL
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-sm p-1 text-fg-dim hover:bg-surface-3 hover:text-fg"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-2 flex items-center justify-between">
          <label
            htmlFor="curl-import-textarea"
            className="font-mono text-[11px] uppercase tracking-wider text-fg-dim"
          >
            Paste a curl command
          </label>
          <button
            type="button"
            onClick={handlePasteFromClipboard}
            className="flex items-center gap-1.5 font-mono text-[11px] text-fg-muted hover:text-fg"
          >
            <ClipboardPaste className="h-3 w-3" />
            Paste from clipboard
          </button>
        </div>

        <textarea
          id="curl-import-textarea"
          autoFocus
          value={raw}
          onChange={(e) => {
            setRaw(e.target.value);
            setClipboardError(null);
          }}
          spellCheck={false}
          placeholder={`curl -X POST https://api.example.com/v1/users \\\n  -H "Content-Type: application/json" \\\n  -d '{"name":"Ada"}'`}
          className="h-32 w-full shrink-0 resize-y rounded-md border border-border bg-surface-1 px-3 py-2.5 font-mono text-xs leading-relaxed text-fg placeholder:text-fg-dim focus:border-info focus:outline-none"
        />

        <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
          {clipboardError && (
            <p className="mb-2 rounded-md border border-error/30 bg-error-dim px-2.5 py-2 font-mono text-[11px] text-error">
              {clipboardError}
            </p>
          )}

          {error && (
            <p className="rounded-md border border-error/30 bg-error-dim px-2.5 py-2 font-mono text-[11px] text-error">
              {error}
            </p>
          )}

          {preview && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 rounded-md border border-border bg-surface-1 px-2.5 py-2">
                <span
                  className={`shrink-0 rounded-md border px-2.5 py-1 font-mono text-xs font-bold tracking-wider ${methodClasses[preview.request.method]}`}
                >
                  {preview.request.method}
                </span>
                <span
                  className="min-w-0 flex-1 truncate font-mono text-xs text-fg"
                  title={preview.request.url}
                >
                  {preview.request.url || "(no URL)"}
                </span>
              </div>

              <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-fg-muted">
                <span>
                  {enabledParamsCount} param
                  {enabledParamsCount === 1 ? "" : "s"}
                </span>
                <span>
                  {enabledHeadersCount} header
                  {enabledHeadersCount === 1 ? "" : "s"}
                </span>
                <span>
                  auth:{" "}
                  {preview.request.auth.type === "none"
                    ? "none"
                    : preview.request.auth.type}
                </span>
                <span>body: {preview.request.bodyType}</span>
              </div>

              {preview.envVarsMatched > 0 && (
                <p className="rounded-md border border-success/30 bg-success-dim px-2.5 py-2 font-mono text-[11px] text-success">
                  {preview.envVarsMatched} value
                  {preview.envVarsMatched === 1 ? "" : "s"} matched your active
                  environment and{" "}
                  {preview.envVarsMatched === 1 ? "was" : "were"} linked as{" "}
                  {"{{variable}}"} reference
                  {preview.envVarsMatched === 1 ? "" : "s"} instead of
                  hardcoded.
                </p>
              )}

              {preview.warnings.length > 0 && (
                <div className="space-y-1 rounded-md border border-redirect/30 bg-redirect-dim px-2.5 py-2">
                  {preview.warnings.map((w, i) => (
                    <p
                      key={i}
                      className="flex items-start gap-1.5 font-mono text-[11px] text-redirect"
                    >
                      <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                      <span>{w}</span>
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}

          {!error && !preview && (
            <p className="rounded-md border border-dashed border-border py-5 text-center font-mono text-xs text-fg-dim">
              Paste a curl command above to preview it here.
            </p>
          )}
        </div>

        <div className="mt-3 flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-border px-3 py-1.5 font-mono text-xs text-fg-muted hover:bg-surface-3"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={!preview}
            className="flex items-center gap-1.5 rounded-md border border-info/40 bg-info-dim px-3 py-1.5 font-mono text-xs font-semibold text-info hover:bg-info/20 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Import into request
          </button>
        </div>
      </div>
    </div>
  );
}
