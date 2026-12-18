"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { HTTP_METHODS, type HttpMethod } from "@/lib/types";
import { methodClasses } from "@/lib/utils";

interface MethodChipProps {
  method: HttpMethod;
  onChange: (method: HttpMethod) => void;
}

export function MethodChip({ method, onChange }: MethodChipProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  return (
    <div className="relative shrink-0" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`flex items-center gap-1 rounded-md border px-2.5 py-1.5 font-mono text-xs font-bold tracking-wider transition-colors ${methodClasses[method]}`}
      >
        {method}
        <ChevronDown className="h-3 w-3 opacity-70" strokeWidth={2.5} />
      </button>

      {open && (
        <ul
          role="listbox"
          className="absolute left-0 top-[calc(100%+6px)] z-30 w-32 overflow-hidden rounded-md border border-border-strong bg-surface-2 py-1 shadow-lg shadow-black/40"
        >
          {HTTP_METHODS.map((m) => (
            <li key={m}>
              <button
                type="button"
                role="option"
                aria-selected={m === method}
                onClick={() => {
                  onChange(m);
                  setOpen(false);
                }}
                className={`flex w-full items-center px-3 py-1.5 text-left font-mono text-xs font-bold tracking-wider hover:bg-surface-3 ${
                  m === method
                    ? methodClasses[m].split(" ")[0]
                    : "text-fg-muted"
                }`}
              >
                {m}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
