"use client";

import { useEffect } from "react";
import { X } from "lucide-react";

interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  wide?: boolean;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function Modal({
  open,
  title,
  onClose,
  wide,
  children,
  footer,
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`flex max-h-[88vh] w-full flex-col rounded-lg border border-border bg-surface-2 p-4 shadow-2xl ${wide ? "max-w-4xl" : "max-w-xl"}`}
      >
        <div className="mb-3 flex shrink-0 items-center justify-between">
          <h2 className="font-mono text-sm font-semibold text-fg">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-md p-1 text-fg-muted hover:bg-surface-3 hover:text-fg"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        {footer && (
          <div className="mt-3 flex shrink-0 justify-end gap-2">{footer}</div>
        )}
      </div>
    </div>
  );
}

export const btnGhost =
  "rounded-md border border-border px-3 py-1.5 font-mono text-xs text-fg-muted hover:bg-surface-3 hover:text-fg disabled:cursor-not-allowed disabled:opacity-50";
export const btnPrimary =
  "flex items-center gap-1.5 rounded-md border border-info/40 bg-info-dim px-3 py-1.5 font-mono text-xs font-semibold text-info hover:bg-info/20 disabled:cursor-not-allowed disabled:opacity-50";
export const inputCls =
  "w-full rounded-md border border-border bg-surface-1 px-2.5 py-1.5 font-mono text-xs text-fg placeholder:text-fg-dim focus:border-info focus:outline-none";
