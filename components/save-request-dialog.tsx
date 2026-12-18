"use client";

import { useEffect, useState } from "react";
import { Plus, X, Save } from "lucide-react";
import type { Collection } from "@/lib/types";

interface SaveRequestDialogProps {
  open: boolean;
  collections: Collection[];
  defaultName?: string;
  onSave: (
    name: string,
    collectionId: string,
    newCollectionName?: string,
  ) => void;
  onClose: () => void;
}

/**
 * Rendered with a fresh `key` each time it's opened (see page.tsx), so this
 * component's own state naturally resets on open instead of needing an
 * effect to sync it — no cascading setState-in-effect.
 */
export function SaveRequestDialog({
  open,
  collections,
  defaultName = "",
  onSave,
  onClose,
}: SaveRequestDialogProps) {
  const [name, setName] = useState(defaultName);
  const [collectionId, setCollectionId] = useState(
    collections[0]?.id ?? "__new__",
  );
  const [newCollectionName, setNewCollectionName] = useState("");

  const isUpdate =
    defaultName.trim() !== "" && name.trim() === defaultName.trim();

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  function submit() {
    const trimmedName = name.trim();
    if (!trimmedName) return;
    if (collectionId === "__new__") {
      const trimmedCollection = newCollectionName.trim();
      if (!trimmedCollection) return;
      onSave(trimmedName, "__new__", trimmedCollection);
    } else {
      onSave(trimmedName, collectionId);
    }
  }

  const canSubmit =
    name.trim() !== "" &&
    (collectionId !== "__new__" || newCollectionName.trim() !== "");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="save-request-title"
        className="relative w-full max-w-sm rounded-lg border border-border-strong bg-surface-2 p-4 shadow-2xl shadow-black/60"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2
            id="save-request-title"
            className="font-mono text-sm font-semibold text-fg"
          >
            {isUpdate ? "Update request" : "Save request"}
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

        {isUpdate && (
          <p className="mb-3 rounded-md border border-info/30 bg-info-dim px-2.5 py-2 font-mono text-[11px] text-info">
            This will overwrite the saved &quot;{defaultName}&quot; request.
            Change the name to save as a new one instead.
          </p>
        )}

        <label className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-fg-dim">
          Request name
        </label>
        <input
          autoFocus
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && canSubmit) submit();
          }}
          placeholder="e.g. Get user profile"
          className="mb-4 w-full rounded-md border border-border bg-surface-1 px-3 py-2 font-mono text-sm text-fg focus:border-info focus:outline-none"
        />

        {!isUpdate && (
          <>
            <label className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-fg-dim">
              Collection
            </label>
            <select
              value={collectionId}
              onChange={(e) => setCollectionId(e.target.value)}
              className="mb-3 w-full rounded-md border border-border bg-surface-1 px-3 py-2 font-mono text-sm text-fg focus:border-info focus:outline-none"
            >
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
              <option value="__new__">+ New collection</option>
            </select>

            {collectionId === "__new__" && (
              <input
                type="text"
                value={newCollectionName}
                onChange={(e) => setNewCollectionName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && canSubmit) submit();
                }}
                placeholder="New collection name"
                className="mb-4 w-full rounded-md border border-border bg-surface-1 px-3 py-2 font-mono text-sm text-fg focus:border-info focus:outline-none"
              />
            )}
          </>
        )}

        <div className="flex justify-end gap-2 pt-1">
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
            disabled={!canSubmit}
            className="flex items-center gap-1.5 rounded-md border border-success/40 bg-success-dim px-3 py-1.5 font-mono text-xs font-semibold text-success hover:bg-success/20 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isUpdate ? (
              <Save className="h-3.5 w-3.5" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            {isUpdate ? "Update" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}
