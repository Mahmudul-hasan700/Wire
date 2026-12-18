import type { HistoryEntry } from "./types";

const MAX_STORED_BODY = 200 * 1024;

/** Shrinks an entry before it is persisted so 50 history items stay small. Full data remains in the live session. */
export function compactForHistory(entry: HistoryEntry): HistoryEntry {
  if (entry.bodyEncoding === "base64") {
    return {
      ...entry,
      responseBody: "",
      bodyTruncated: entry.responseBody.length > 0 ? true : undefined,
    };
  }
  if (entry.responseBody.length > MAX_STORED_BODY) {
    return {
      ...entry,
      responseBody: entry.responseBody.slice(0, MAX_STORED_BODY),
      bodyTruncated: true,
    };
  }
  return entry;
}
