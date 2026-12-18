import type {
  CollectionEntry,
  Collection,
  Environment,
  HistoryEntry,
} from "./types";

// No mock history or collections — the app starts with real, empty state
// and fills in only from actual usage stored in localStorage.
export const SEED_HISTORY: HistoryEntry[] = [];
export const SEED_COLLECTION_ENTRIES: CollectionEntry[] = [];
export const SEED_COLLECTIONS: Collection[] = [];

export const MAX_HISTORY_ENTRIES = 50;

// A default environment is still useful as a starting point for env-var
// interpolation, but it ships empty rather than pre-filled with fake values.
export const SEED_ENVIRONMENTS: Environment[] = [
  {
    id: "env-default",
    name: "Default",
    vars: [],
  },
];
