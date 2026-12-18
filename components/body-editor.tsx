"use client";

import { toast } from "sonner";
import { tryFormatJson } from "@/lib/utils";
import type { BodyType, KeyValuePair, RequestDraft } from "@/lib/types";
import { KeyValueTable } from "./key-value-table";

interface BodyEditorProps {
  body: string;
  bodyType: BodyType;
  formFields: KeyValuePair[];
  graphqlVariables: string;
  onChange: (patch: Partial<RequestDraft>) => void;
}

const TYPES: { id: BodyType; label: string }[] = [
  { id: "none", label: "none" },
  { id: "json", label: "json" },
  { id: "text", label: "text" },
  { id: "form", label: "form" },
  { id: "graphql", label: "graphql" },
];

const areaCls =
  "w-full resize-y rounded-md border border-border bg-surface-1 px-3 py-2.5 font-mono text-xs leading-relaxed text-fg placeholder:text-fg-dim focus:border-info focus:outline-none";

export function BodyEditor({
  body,
  bodyType,
  formFields,
  graphqlVariables,
  onChange,
}: BodyEditorProps) {
  function formatJson(
    text: string,
    apply: (formatted: string) => void,
    what: string,
  ) {
    const { formatted, isJson } = tryFormatJson(text);
    if (!isJson) {
      toast.error(`${what} isn't valid JSON — can't format`);
      return;
    }
    apply(formatted);
  }

  return (
    <div className="w-full space-y-2 py-1">
      <div className="flex items-center justify-between">
        <div className="flex flex-wrap gap-1.5">
          {TYPES.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onChange({ bodyType: t.id })}
              className={`rounded-md border px-2.5 py-1 font-mono text-xs uppercase tracking-wide ${
                bodyType === t.id
                  ? "border-info/50 bg-info-dim text-info"
                  : "border-border text-fg-muted hover:text-fg"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        {bodyType === "json" && (
          <button
            type="button"
            onClick={() =>
              formatJson(body, (b) => onChange({ body: b }), "Body")
            }
            className="font-mono text-xs text-fg-muted hover:text-success"
          >
            Format JSON
          </button>
        )}
      </div>

      {bodyType === "none" && (
        <p className="rounded-md border border-dashed border-border py-6 text-center font-mono text-xs text-fg-dim">
          This request has no body
        </p>
      )}

      {(bodyType === "json" || bodyType === "text") && (
        <textarea
          value={body}
          onChange={(e) => onChange({ body: e.target.value })}
          spellCheck={false}
          placeholder={bodyType === "json" ? "{\n  \n}" : "Raw request body..."}
          className={`${areaCls} h-56`}
        />
      )}

      {bodyType === "form" && (
        <>
          <KeyValueTable
            rows={formFields}
            onChange={(rows) => onChange({ formFields: rows })}
            keyPlaceholder="field"
            addLabel="Add field"
          />
          <p className="font-mono text-[11px] text-fg-dim">
            Sent as application/x-www-form-urlencoded. Values are URL-encoded
            for you.
          </p>
        </>
      )}

      {bodyType === "graphql" && (
        <div className="space-y-2">
          <textarea
            value={body}
            onChange={(e) => onChange({ body: e.target.value })}
            spellCheck={false}
            placeholder={"query {\n  viewer { id }\n}"}
            className={`${areaCls} h-40`}
          />
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase tracking-wider text-fg-dim">
              Variables (JSON)
            </span>
            <button
              type="button"
              onClick={() =>
                formatJson(
                  graphqlVariables,
                  (b) => onChange({ graphqlVariables: b }),
                  "Variables",
                )
              }
              className="font-mono text-xs text-fg-muted hover:text-success"
            >
              Format
            </button>
          </div>
          <textarea
            value={graphqlVariables}
            onChange={(e) => onChange({ graphqlVariables: e.target.value })}
            spellCheck={false}
            placeholder="{}"
            className={`${areaCls} h-24`}
          />
          <p className="font-mono text-[11px] text-fg-dim">
            Sent as a JSON POST: {"{ query, variables }"}.
          </p>
        </div>
      )}
    </div>
  );
}
