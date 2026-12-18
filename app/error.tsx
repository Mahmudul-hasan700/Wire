"use client";

import { useEffect } from "react";

/** Last-resort boundary: keeps a render error from leaving a blank page, and never loses saved data (it lives in IndexedDB). */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex h-screen flex-col items-center justify-center gap-4 bg-bg p-6 text-center">
      <h1 className="font-mono text-lg font-semibold text-fg">Something went wrong</h1>
      <p className="max-w-md font-mono text-xs text-fg-muted">
        Wire hit an unexpected error. Your collections, environments and history are stored locally and haven&apos;t been touched.
      </p>
      <pre className="max-w-xl overflow-auto rounded-md border border-border bg-surface-1 p-3 text-left font-mono text-[11px] text-error">
        {error.message}
      </pre>
      <button type="button" onClick={reset} className="rounded-md border border-info/40 bg-info-dim px-3 py-1.5 font-mono text-xs font-semibold text-info hover:bg-info/20">
        Try again
      </button>
    </div>
  );
}
