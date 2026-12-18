"use client";

import { useRef, useState } from "react";
import { AlertTriangle, Download, Upload } from "lucide-react";
import { toast } from "sonner";
import type { Collection, CollectionEntry, Environment } from "@/lib/types";
import {
  buildWorkspaceExport,
  decryptText,
  encryptText,
  isEncryptedFile,
  parseImport,
  type ImportResult,
} from "@/lib/workspace";
import { downloadBlob } from "@/lib/download";
import { Modal, btnGhost, btnPrimary, inputCls } from "./modal";

interface Props {
  open: boolean;
  collections: Collection[];
  entries: CollectionEntry[];
  environments: Environment[];
  onImport: (result: ImportResult) => void;
  onClose: () => void;
}

const KIND_LABEL: Record<ImportResult["kind"], string> = {
  wire: "Wire backup",
  postman: "Postman collection",
  "postman-env": "Postman environment",
  openapi: "OpenAPI / Swagger spec",
};

export function WorkspaceDialog({
  open,
  collections,
  entries,
  environments,
  onImport,
  onClose,
}: Props) {
  const [mode, setMode] = useState<"export" | "import">("export");
  const [encrypt, setEncrypt] = useState(false);
  const [passphrase, setPassphrase] = useState("");
  const [text, setText] = useState("");
  const [importPass, setImportPass] = useState("");
  const [preview, setPreview] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const needsPass = text !== "" && isEncryptedFile(text);

  async function doExport() {
    setBusy(true);
    try {
      let content = buildWorkspaceExport({
        collections,
        entries,
        environments,
      });
      let name = `wire-backup-${new Date().toISOString().slice(0, 10)}.json`;
      if (encrypt) {
        if (passphrase.length < 6) {
          toast.error("Use a passphrase of at least 6 characters");
          return;
        }
        content = await encryptText(content, passphrase);
        name = name.replace(".json", ".wire-encrypted.json");
      }
      downloadBlob(name, content, "application/json");
      toast.success(
        encrypt ? "Encrypted backup downloaded" : "Backup downloaded",
      );
    } finally {
      setBusy(false);
    }
  }

  async function analyse(source: string, pass: string) {
    setError(null);
    setPreview(null);
    if (!source.trim()) return;
    try {
      let content = source;
      if (isEncryptedFile(source)) {
        if (!pass) return;
        content = await decryptText(source, pass);
      }
      setPreview(parseImport(content));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read this file.");
    }
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (file.size > 20 * 1024 * 1024)
      return setError("File is larger than 20 MB.");
    const content = await file.text();
    setText(content);
    await analyse(content, importPass);
  }

  function reset() {
    setText("");
    setPreview(null);
    setError(null);
    setImportPass("");
    if (fileRef.current) fileRef.current.value = "";
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Import / export"
      footer={
        mode === "import" ? (
          <>
            <button type="button" onClick={onClose} className={btnGhost}>
              Cancel
            </button>
            <button
              type="button"
              disabled={!preview}
              onClick={() => {
                if (preview) {
                  onImport(preview);
                  reset();
                }
              }}
              className={btnPrimary}
            >
              <Upload className="h-3.5 w-3.5" />
              Import
            </button>
          </>
        ) : undefined
      }
    >
      <div className="mb-3 flex gap-1.5">
        {(["export", "import"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            className={`rounded-md border px-2.5 py-1 font-mono text-xs capitalize ${mode === m ? "border-info/50 bg-info-dim text-info" : "border-border text-fg-muted hover:text-fg"}`}
          >
            {m}
          </button>
        ))}
      </div>

      {mode === "export" ? (
        <div className="space-y-3">
          <p className="font-mono text-xs text-fg-muted">
            {collections.length} collection{collections.length === 1 ? "" : "s"}
            , {entries.length} saved request{entries.length === 1 ? "" : "s"},{" "}
            {environments.length} environment
            {environments.length === 1 ? "" : "s"}. History is not included.
          </p>
          <div className="flex items-start gap-2 rounded-md border border-redirect/30 bg-redirect-dim px-2.5 py-2 font-mono text-[11px] text-redirect">
            <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
            Backups contain your saved tokens, passwords and environment values
            in plain text unless you encrypt them.
          </div>
          <label className="flex items-center gap-2 font-mono text-xs text-fg">
            <input
              type="checkbox"
              checked={encrypt}
              onChange={(e) => setEncrypt(e.target.checked)}
              className="accent-success"
            />
            Encrypt with a passphrase (AES-256-GCM)
          </label>
          {encrypt && (
            <input
              type="password"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              placeholder="Passphrase (min 6 characters)"
              className={inputCls}
              autoComplete="new-password"
            />
          )}
          <button
            type="button"
            onClick={doExport}
            disabled={busy}
            className={btnPrimary}
          >
            <Download className="h-3.5 w-3.5" />
            Download backup
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="font-mono text-xs text-fg-muted">
            Wire backups, Postman collections (v2.x) and environments, and
            OpenAPI 3 / Swagger 2 specs (JSON or YAML). Imported items are
            added; nothing is overwritten.
          </p>
          <input
            ref={fileRef}
            type="file"
            accept=".json,.yaml,.yml,application/json"
            onChange={(e) => onFile(e.target.files?.[0])}
            className="block w-full font-mono text-xs text-fg-muted file:mr-3 file:rounded-md file:border file:border-border file:bg-surface-3 file:px-2.5 file:py-1 file:font-mono file:text-xs file:text-fg"
          />
          <textarea
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              analyse(e.target.value, importPass);
            }}
            placeholder="…or paste JSON / YAML here"
            spellCheck={false}
            className="h-32 w-full resize-y rounded-md border border-border bg-surface-1 px-3 py-2 font-mono text-xs text-fg placeholder:text-fg-dim focus:border-info focus:outline-none"
          />
          {needsPass && (
            <input
              type="password"
              value={importPass}
              onChange={(e) => {
                setImportPass(e.target.value);
                analyse(text, e.target.value);
              }}
              placeholder="Passphrase for this encrypted backup"
              className={inputCls}
              autoComplete="off"
            />
          )}
          {error && (
            <p className="rounded-md border border-error/30 bg-error-dim px-2.5 py-2 font-mono text-[11px] text-error">
              {error}
            </p>
          )}
          {preview && (
            <div className="space-y-2 rounded-md border border-border bg-surface-1 px-3 py-2.5 font-mono text-xs text-fg-muted">
              <p className="text-fg">{KIND_LABEL[preview.kind]}</p>
              <p>
                {preview.entries.length} request
                {preview.entries.length === 1 ? "" : "s"} ·{" "}
                {preview.collections.length} collection
                {preview.collections.length === 1 ? "" : "s"} ·{" "}
                {preview.environments.length} environment
                {preview.environments.length === 1 ? "" : "s"}
              </p>
              {preview.warnings.map((w, i) => (
                <p key={i} className="flex items-start gap-1.5 text-redirect">
                  <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                  {w}
                </p>
              ))}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
