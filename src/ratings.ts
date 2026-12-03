/**
 * Personal album ratings: a 0–10 score in half points plus an optional short review.
 * Stored only on this device (localStorage), like the collection; see backup.ts to move them.
 */

export interface Rating {
  /** 0..10, multiples of 0.5. */
  score: number;
  /** Optional short review (trimmed, at most REVIEW_MAX characters). */
  review?: string;
  /** ISO timestamp of the last change: the newest wins when merging a backup. */
  at: string;
}

export interface RatingsState {
  version: 1;
  items: Record<string, Rating>;
}

export const REVIEW_MAX = 280;
const KEY = 'disk-discovery:ratings';

/** Clamps to 0..10 and rounds to the nearest half point; NaN → null. */
export function normalizeScore(v: number): number | null {
  if (!Number.isFinite(v)) return null;
  return Math.round(Math.min(10, Math.max(0, v)) * 2) / 2;
}

/** "8,5" / "10" — Brazilian decimal comma. */
export function formatScore(score: number): string {
  return Number.isInteger(score) ? String(score) : score.toFixed(1).replace('.', ',');
}

/** One-word verdict, magazine style. */
export function verdict(score: number): string {
  if (score >= 10) return 'Obra-prima';
  if (score >= 8.5) return 'Ótimo';
  if (score >= 7) return 'Bom';
  if (score >= 5) return 'Ok';
  if (score >= 2.5) return 'Fraco';
  return 'Pula';
}

/** Coarse bucket for analytics (never the review text). */
export function scoreBucket(score: number): string {
  if (score < 5) return '0-4.5';
  if (score < 7) return '5-6.5';
  if (score < 8.5) return '7-8';
  return '8.5-10';
}

export function cleanReview(text: string | undefined): string | undefined {
  const t = (text ?? '').replace(/\s+/g, ' ').trim().slice(0, REVIEW_MAX);
  return t || undefined;
}

/** Validates untrusted data (storage, backups): drops anything malformed. */
export function sanitizeRatings(raw: unknown): RatingsState {
  const out: RatingsState = { version: 1, items: {} };
  const items = (raw as Partial<RatingsState> | null)?.items;
  if (!items || typeof items !== 'object') return out;
  for (const [id, r] of Object.entries(items)) {
    const score = normalizeScore(Number((r as Rating)?.score));
    const at = typeof (r as Rating)?.at === 'string' && !Number.isNaN(Date.parse((r as Rating).at)) ? (r as Rating).at : null;
    if (score === null || !at || typeof id !== 'string' || id.length > 120) continue;
    const review = cleanReview(typeof (r as Rating).review === 'string' ? (r as Rating).review : undefined);
    out.items[id] = review ? { score, review, at } : { score, at };
  }
  return out;
}

/** Union by album; when both sides rated the same album, the most recent change wins. */
export function mergeRatings(a: RatingsState, b: RatingsState): RatingsState {
  const items = { ...a.items };
  for (const [id, r] of Object.entries(b.items)) {
    const mine = items[id];
    if (!mine || Date.parse(r.at) > Date.parse(mine.at)) items[id] = r;
  }
  return { version: 1, items };
}

type Listener = () => void;

export class Ratings {
  private state: RatingsState;
  private readonly listeners = new Set<Listener>();

  constructor(private readonly storage: Storage | null = safeStorage()) {
    this.state = this.load();
  }

  get(id: string): Rating | undefined {
    return this.state.items[id];
  }

  get count(): number {
    return Object.keys(this.state.items).length;
  }

  /** Average score, or null without ratings. */
  get average(): number | null {
    const all = Object.values(this.state.items);
    return all.length ? all.reduce((s, r) => s + r.score, 0) / all.length : null;
  }

  set(id: string, score: number, review?: string, now = new Date()): Rating | undefined {
    const s = normalizeScore(score);
    if (s === null) return undefined;
    const clean = cleanReview(review);
    const r: Rating = clean ? { score: s, review: clean, at: now.toISOString() } : { score: s, at: now.toISOString() };
    this.state.items[id] = r;
    this.save();
    return r;
  }

  remove(id: string): void {
    if (!(id in this.state.items)) return;
    delete this.state.items[id];
    this.save();
  }

  snapshot(): RatingsState {
    return structuredClone(this.state);
  }

  /** Merges a (sanitized) backup in; returns how many albums got a new or newer rating. */
  merge(incoming: RatingsState): number {
    const before = this.state;
    this.state = mergeRatings(before, incoming);
    const changed = Object.keys(this.state.items).filter((id) => this.state.items[id] !== before.items[id]).length;
    this.save();
    return changed;
  }

  onChange(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private load(): RatingsState {
    try {
      const raw = this.storage?.getItem(KEY);
      return raw ? sanitizeRatings(JSON.parse(raw)) : { version: 1, items: {} };
    } catch {
      return { version: 1, items: {} };
    }
  }

  private save(): void {
    try {
      this.storage?.setItem(KEY, JSON.stringify(this.state));
    } catch {
      /* quota / disabled storage: keep in-memory state */
    }
    for (const fn of this.listeners) fn();
  }
}

function safeStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
