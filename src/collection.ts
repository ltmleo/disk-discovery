export interface Entry {
  count: number;
  /** ISO timestamp of the first pull. */
  firstAt: string;
}

export interface CollectionState {
  version: 1;
  pulls: number;
  entries: Record<string, Entry>;
}

const KEY = 'disk-discovery:collection';

function empty(): CollectionState {
  return { version: 1, pulls: 0, entries: {} };
}

/**
 * localStorage-backed collection. Every access is guarded: storage can be
 * unavailable (private mode, blocked cookies) and the app must still work in-memory.
 */
export class Collection {
  private state: CollectionState;

  constructor(private readonly storage: Storage | null = safeStorage()) {
    this.state = this.load();
  }

  get pulls(): number {
    return this.state.pulls;
  }

  get(id: string): Entry | undefined {
    return this.state.entries[id];
  }

  has(id: string): boolean {
    return id in this.state.entries;
  }

  get uniqueCount(): number {
    return Object.keys(this.state.entries).length;
  }

  /** Records a pull and reports whether it was a new discovery. */
  add(id: string, now = new Date()): { isNew: boolean; entry: Entry } {
    const prev = this.state.entries[id];
    const entry: Entry = prev
      ? { ...prev, count: prev.count + 1 }
      : { count: 1, firstAt: now.toISOString() };
    this.state.entries[id] = entry;
    this.state.pulls += 1;
    this.save();
    return { isNew: !prev, entry };
  }

  snapshot(): CollectionState {
    return structuredClone(this.state);
  }

  /** Merges a (sanitized) backup in; returns how many albums are new to this device. */
  merge(incoming: CollectionState): number {
    const added = Object.keys(incoming.entries).filter((id) => !(id in this.state.entries)).length;
    this.state = mergeCollections(this.state, incoming);
    this.save();
    return added;
  }

  reset(): void {
    this.state = empty();
    this.save();
  }

  private load(): CollectionState {
    try {
      const raw = this.storage?.getItem(KEY);
      return raw ? sanitizeCollection(JSON.parse(raw)) : empty();
    } catch {
      return empty();
    }
  }

  private save(): void {
    try {
      this.storage?.setItem(KEY, JSON.stringify(this.state));
    } catch {
      /* quota / disabled storage: keep in-memory state */
    }
  }
}

/** Validates untrusted data (storage, backups): drops malformed entries. */
export function sanitizeCollection(raw: unknown): CollectionState {
  const parsed = raw as Partial<CollectionState> | null;
  if (!parsed || parsed.version !== 1 || typeof parsed.entries !== 'object' || !parsed.entries) return empty();
  const entries: Record<string, Entry> = {};
  for (const [id, e] of Object.entries(parsed.entries)) {
    const count = Math.floor(Number((e as Entry)?.count));
    const firstAt = (e as Entry)?.firstAt;
    if (id.length > 120 || !(count >= 1) || typeof firstAt !== 'string' || Number.isNaN(Date.parse(firstAt))) continue;
    entries[id] = { count, firstAt };
  }
  const total = Object.values(entries).reduce((s, e) => s + e.count, 0);
  return { version: 1, pulls: Math.max(Math.floor(Number(parsed.pulls)) || 0, total), entries };
}

/**
 * Union of two collections of the same player (e.g. Safari → installed app):
 * per album the higher copy count and the earliest discovery date; pulls never go down.
 */
export function mergeCollections(a: CollectionState, b: CollectionState): CollectionState {
  const entries: Record<string, Entry> = { ...a.entries };
  for (const [id, e] of Object.entries(b.entries)) {
    const mine = entries[id];
    entries[id] = mine
      ? { count: Math.max(mine.count, e.count), firstAt: Date.parse(e.firstAt) < Date.parse(mine.firstAt) ? e.firstAt : mine.firstAt }
      : { ...e };
  }
  const total = Object.values(entries).reduce((s, e) => s + e.count, 0);
  return { version: 1, pulls: Math.max(a.pulls, b.pulls, total), entries };
}

function safeStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
