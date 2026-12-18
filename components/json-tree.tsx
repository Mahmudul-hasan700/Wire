"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";

const MAX_CHILDREN = 200;

function Primitive({ value }: { value: unknown }) {
  if (typeof value === "string")
    return (
      <span className="break-all text-success">{JSON.stringify(value)}</span>
    );
  if (typeof value === "number")
    return <span className="text-info">{String(value)}</span>;
  if (typeof value === "boolean")
    return <span className="text-redirect">{String(value)}</span>;
  return <span className="text-fg-dim">null</span>;
}

function Node({
  name,
  value,
  depth,
  openDepth,
}: {
  name?: string;
  value: unknown;
  depth: number;
  openDepth: number;
}) {
  const isContainer = value !== null && typeof value === "object";
  const [open, setOpen] = useState(depth < openDepth);
  const [limit, setLimit] = useState(MAX_CHILDREN);

  const label =
    name !== undefined ? (
      <span className="text-json-key">{JSON.stringify(name)}</span>
    ) : null;

  if (!isContainer) {
    return (
      <div className="pl-4">
        {label}
        {label && <span className="text-fg-dim">: </span>}
        <Primitive value={value} />
      </div>
    );
  }

  const isArr = Array.isArray(value);
  const entries: [string, unknown][] = isArr
    ? (value as unknown[]).map((v, i) => [String(i), v])
    : Object.entries(value as object);
  const [openB, closeB] = isArr ? ["[", "]"] : ["{", "}"];

  return (
    <div className={depth === 0 ? "" : "pl-4"}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="-ml-4 inline-flex items-center text-left hover:text-fg"
        aria-expanded={open}
      >
        {open ? (
          <ChevronDown className="h-3 w-3 shrink-0 text-fg-dim" />
        ) : (
          <ChevronRight className="h-3 w-3 shrink-0 text-fg-dim" />
        )}
        {depth === 0 && <span className="w-4" />}
        {label}
        {label && <span className="text-fg-dim">: </span>}
        <span className="text-fg-muted">{openB}</span>
        {!open && (
          <span className="text-fg-dim">
            {" "}
            {entries.length}{" "}
            {isArr
              ? entries.length === 1
                ? "item"
                : "items"
              : entries.length === 1
                ? "key"
                : "keys"}{" "}
            {closeB}
          </span>
        )}
      </button>
      {open && (
        <>
          <div className="border-l border-border/60 ml-1">
            {entries.slice(0, limit).map(([k, v]) => (
              <Node
                key={k}
                name={isArr ? undefined : k}
                value={v}
                depth={depth + 1}
                openDepth={openDepth}
              />
            ))}
            {entries.length > limit && (
              <button
                type="button"
                onClick={() => setLimit((l) => l + MAX_CHILDREN)}
                className="pl-4 text-fg-dim hover:text-info"
              >
                … show {Math.min(MAX_CHILDREN, entries.length - limit)} more (
                {entries.length - limit} hidden)
              </button>
            )}
            {entries.length === 0 && (
              <div className="pl-4 text-fg-dim">empty</div>
            )}
          </div>
          <div className="text-fg-muted">{closeB}</div>
        </>
      )}
    </div>
  );
}

/** Collapsible JSON tree. Change `version` to re-apply `openDepth` (expand/collapse all). */
export function JsonTree({
  value,
  openDepth = 2,
  version = 0,
}: {
  value: unknown;
  openDepth?: number;
  version?: number;
}) {
  return (
    <div className="font-mono text-xs leading-relaxed text-fg">
      <Node key={version} value={value} depth={0} openDepth={openDepth} />
    </div>
  );
}
