"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  kvGet,
  kvSet,
  legacyLocalStorageGet,
  legacyLocalStorageRemove,
} from "@/lib/idb";

const CHANNEL = "wire-storage";

/**
 * Persistent state backed by IndexedDB (name kept for compatibility — values
 * written by older versions to localStorage are migrated on first load).
 * Other tabs are kept in sync through a BroadcastChannel.
 */
export function useLocalStorageState<T>(
  key: string,
  initialValue: T,
  sanitize?: (value: unknown) => T,
): [T, (value: T | ((prev: T) => T)) => void, boolean] {
  const [state, setState] = useState<T>(initialValue);
  const [hydrated, setHydrated] = useState(false);
  const lastSaved = useRef<string>("");
  const channelRef = useRef<BroadcastChannel | null>(null);
  const warnedRef = useRef(false);
  const initialRef = useRef(initialValue);
  const sanitizeRef = useRef(sanitize);
  useEffect(() => {
    sanitizeRef.current = sanitize;
  });

  useEffect(() => {
    let cancelled = false;

    const apply = (raw: unknown) => {
      let value = initialRef.current;
      if (raw !== undefined) {
        try {
          value = sanitizeRef.current ? sanitizeRef.current(raw) : (raw as T);
        } catch {
          value = initialRef.current;
        }
      }
      lastSaved.current = JSON.stringify(value);
      return value;
    };

    (async () => {
      let raw = await kvGet(key);
      let migrated = false;
      if (raw === undefined) {
        const legacy = legacyLocalStorageGet(key);
        if (legacy !== undefined) {
          raw = legacy;
          migrated = true;
        }
      }
      if (cancelled) return;
      const value = apply(raw);
      setState(value);
      setHydrated(true);
      if (migrated) {
        try {
          if (await kvSet(key, value)) legacyLocalStorageRemove(key);
        } catch {
          /* keep legacy copy */
        }
      }
    })();

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      channel = new BroadcastChannel(CHANNEL);
      channelRef.current = channel;
      channel.onmessage = async (e: MessageEvent<{ key?: string }>) => {
        if (e.data?.key !== key) return;
        const raw = await kvGet(key);
        if (!cancelled && raw !== undefined) setState(apply(raw));
      };
    }

    return () => {
      cancelled = true;
      channel?.close();
      channelRef.current = null;
    };
  }, [key]);

  useEffect(() => {
    if (!hydrated) return;
    const json = JSON.stringify(state);
    if (json === lastSaved.current) return;
    lastSaved.current = json;
    kvSet(key, state)
      .then(() => channelRef.current?.postMessage({ key }))
      .catch(() => {
        if (!warnedRef.current) {
          warnedRef.current = true;
          toast.error(
            "Couldn't save to local storage — recent changes may be lost on reload.",
          );
        }
      });
  }, [state, hydrated, key]);

  const set = useCallback((value: T | ((prev: T) => T)) => setState(value), []);
  return [state, set, hydrated];
}
