"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface UseResizableWidthOptions {
  storageKey: string;
  defaultWidth: number;
  minWidth: number;
  maxWidth: number;
}

function readStoredWidth(
  storageKey: string,
  fallback: number,
  minWidth: number,
  maxWidth: number,
): number {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (raw) {
      const parsed = Number(raw);
      if (!Number.isNaN(parsed)) {
        return Math.min(maxWidth, Math.max(minWidth, parsed));
      }
    }
  } catch {
    // ignore
  }
  return fallback;
}

/**
 * Drag-to-resize width state for a panel whose handle sits on its LEFT edge
 * (dragging left grows the panel, dragging right shrinks it). Persists to
 * localStorage so the size sticks across reloads.
 *
 * Starts at `defaultWidth` (matching SSR output, avoiding a hydration
 * mismatch), then applies the stored width via a microtask-deferred update
 * once mounted — same pattern as useLocalStorageState.
 */
export function useResizableWidth({
  storageKey,
  defaultWidth,
  minWidth,
  maxWidth,
}: UseResizableWidthOptions) {
  const [width, setWidth] = useState(defaultWidth);
  const [resizing, setResizing] = useState(false);
  const dragState = useRef<{ startX: number; startWidth: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      setWidth(readStoredWidth(storageKey, defaultWidth, minWidth, maxWidth));
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  const handlePointerMove = useCallback(
    (e: PointerEvent) => {
      if (!dragState.current) return;
      const delta = dragState.current.startX - e.clientX;
      const next = Math.min(
        maxWidth,
        Math.max(minWidth, dragState.current.startWidth + delta),
      );
      setWidth(next);
    },
    [minWidth, maxWidth],
  );

  const stopResizing = useCallback(() => {
    dragState.current = null;
    setResizing(false);
    setWidth((w) => {
      try {
        window.localStorage.setItem(storageKey, String(w));
      } catch {
        // ignore
      }
      return w;
    });
  }, [storageKey]);

  useEffect(() => {
    if (!resizing) return;
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", stopResizing);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", stopResizing);
    };
  }, [resizing, handlePointerMove, stopResizing]);

  function startResizing(e: React.PointerEvent) {
    dragState.current = { startX: e.clientX, startWidth: width };
    setResizing(true);
  }

  function resetWidth() {
    setWidth(defaultWidth);
    try {
      window.localStorage.setItem(storageKey, String(defaultWidth));
    } catch {
      // ignore
    }
  }

  return { width, resizing, startResizing, resetWidth };
}
