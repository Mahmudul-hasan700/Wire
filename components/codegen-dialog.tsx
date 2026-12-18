"use client";

import { useMemo, useState } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { CODEGEN_LANGS, generateCode, type CodegenLang } from "@/lib/codegen";
import type { EnvVar, RequestDraft } from "@/lib/types";
import { Modal, btnPrimary } from "./modal";

interface Props {
  open: boolean;
  draft: RequestDraft;
  envVars: EnvVar[];
  onClose: () => void;
}

export function CodegenDialog({ open, draft, envVars, onClose }: Props) {
  const [lang, setLang] = useState<CodegenLang>("curl");
  const code = useMemo(
    () =>
      open
        ? generateCode(
            lang,
            { ...draft, url: draft.url || "https://" },
            envVars,
          )
        : "",
    [open, lang, draft, envVars],
  );

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      toast.success("Code copied");
    } catch {
      toast.error("Couldn't copy to clipboard");
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Generate code"
      wide
      footer={
        <button type="button" onClick={copy} className={btnPrimary}>
          <Copy className="h-3.5 w-3.5" />
          Copy
        </button>
      }
    >
      <div className="mb-3 flex flex-wrap gap-1.5">
        {CODEGEN_LANGS.map((l) => (
          <button
            key={l.id}
            type="button"
            onClick={() => setLang(l.id)}
            className={`rounded-md border px-2.5 py-1 font-mono text-xs ${lang === l.id ? "border-info/50 bg-info-dim text-info" : "border-border text-fg-muted hover:text-fg"}`}
          >
            {l.label}
          </button>
        ))}
      </div>
      <pre className="max-h-[55vh] overflow-auto rounded-md border border-border bg-surface-1 p-3 font-mono text-xs leading-relaxed text-fg">
        {code}
      </pre>
      <p className="mt-2 font-mono text-[11px] text-fg-dim">
        Variables from the active environment are resolved. {"{{$uuid}}"}-style
        values are generated once here.
      </p>
    </Modal>
  );
}
