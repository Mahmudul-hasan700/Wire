"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { Environment } from "@/lib/types";
import { genId } from "@/lib/utils";

interface EnvironmentSwitcherProps {
  environments: Environment[];
  activeId: string;
  onSelect: (id: string) => void;
  onCreate: (env: Environment) => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
}

export function EnvironmentSwitcher({
  environments,
  activeId,
  onSelect,
  onCreate,
  onRename,
  onDelete,
}: EnvironmentSwitcherProps) {
  const [open, setOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  const active = environments.find((e) => e.id === activeId) ?? environments[0];

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
        setRenamingId(null);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  function startRename(env: Environment) {
    setRenamingId(env.id);
    setDraftName(env.name);
  }

  function commitRename(id: string) {
    const trimmed = draftName.trim();
    if (trimmed) {
      onRename(id, trimmed);
    }
    setRenamingId(null);
  }

  function handleCreate() {
    const newEnv: Environment = {
      id: genId(),
      name: "New environment",
      vars: [],
    };
    onCreate(newEnv);
    onSelect(newEnv.id);
    startRename(newEnv);
  }

  function handleDelete(id: string) {
    if (environments.length <= 1) {
      toast.error("You need at least one environment");
      return;
    }
    onDelete(id);
    if (id === activeId) {
      const next = environments.find((e) => e.id !== id);
      if (next) onSelect(next.id);
    }
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex items-center gap-2 rounded-md border border-border bg-surface-2 px-2.5 py-1 hover:border-border-strong"
      >
        <span className="relative flex h-2 w-2 shrink-0">
          <span className="absolute inline-flex h-full w-full animate-pulse-dot rounded-full bg-success opacity-60" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-success" />
        </span>
        <span className="font-mono text-xs text-fg-muted">
          {active?.name ?? "No environment"}
        </span>
        <ChevronDown className="h-3 w-3 text-fg-dim" />
      </button>

      {open && (
        <div className="absolute right-0 top-[calc(100%+6px)] z-30 w-64 overflow-hidden rounded-md border border-border-strong bg-surface-2 shadow-lg shadow-black/40">
          <ul role="listbox" className="max-h-64 overflow-y-auto py-1">
            {environments.map((env) => (
              <li key={env.id} className="group flex items-center gap-1 px-1.5">
                {renamingId === env.id ? (
                  <input
                    autoFocus
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commitRename(env.id);
                      if (e.key === "Escape") setRenamingId(null);
                    }}
                    onBlur={() => commitRename(env.id)}
                    className="min-w-0 flex-1 rounded-sm border border-info bg-surface-1 px-2 py-1.5 font-mono text-xs text-fg focus:outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    role="option"
                    aria-selected={env.id === activeId}
                    onClick={() => {
                      onSelect(env.id);
                      setOpen(false);
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2 rounded-sm px-2 py-1.5 text-left font-mono text-xs text-fg-muted hover:bg-surface-3 hover:text-fg"
                  >
                    <Check
                      className={`h-3 w-3 shrink-0 ${env.id === activeId ? "text-success" : "text-transparent"}`}
                    />
                    <span className="truncate">{env.name}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => startRename(env)}
                  aria-label={`Rename ${env.name}`}
                  className="shrink-0 rounded-sm p-1.5 text-fg-dim opacity-0 hover:text-fg group-hover:opacity-100"
                >
                  <Pencil className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(env.id)}
                  aria-label={`Delete ${env.name}`}
                  className="shrink-0 rounded-sm p-1.5 text-fg-dim opacity-0 hover:text-error group-hover:opacity-100"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </li>
            ))}
          </ul>
          <div className="border-t border-border p-1">
            <button
              type="button"
              onClick={handleCreate}
              className="flex w-full items-center gap-1.5 rounded-sm px-2 py-1.5 font-mono text-xs text-fg-muted hover:bg-surface-3 hover:text-success"
            >
              <Plus className="h-3.5 w-3.5" />
              New environment
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
