import { describe, expect, it } from 'vitest';
import { Ratings, formatScore, mergeRatings, normalizeScore, sanitizeRatings, verdict, REVIEW_MAX } from './ratings';

const mem = (): Storage => {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k), clear: () => m.clear(), key: () => null, length: 0 };
};

describe('ratings', () => {
  it('normalizes to half points in 0..10', () => {
    expect(normalizeScore(8.3)).toBe(8.5);
    expect(normalizeScore(8.2)).toBe(8);
    expect(normalizeScore(-3)).toBe(0);
    expect(normalizeScore(42)).toBe(10);
    expect(normalizeScore(NaN)).toBeNull();
  });

  it('formats with a decimal comma and gives a verdict', () => {
    expect(formatScore(8.5)).toBe('8,5');
    expect(formatScore(10)).toBe('10');
    expect(verdict(10)).toBe('Obra-prima');
    expect(verdict(8.5)).toBe('Ótimo');
    expect(verdict(0)).toBe('Pula');
  });

  it('persists, trims the review and computes the average', () => {
    const storage = mem();
    const r = new Ratings(storage);
    r.set('a', 9, `  muito   bom ${'x'.repeat(400)}`);
    r.set('b', 6);
    const again = new Ratings(storage);
    expect(again.get('a')!.review!.length).toBe(REVIEW_MAX);
    expect(again.get('a')!.review!.startsWith('muito bom')).toBe(true);
    expect(again.average).toBe(7.5);
    again.remove('a');
    expect(new Ratings(storage).count).toBe(1);
  });

  it('drops malformed entries from untrusted data', () => {
    const s = sanitizeRatings({ items: { ok: { score: 7, at: '2026-01-01T00:00:00Z' }, bad: { score: 'x', at: 'y' }, nodate: { score: 3 } } });
    expect(Object.keys(s.items)).toEqual(['ok']);
  });

  it('merges keeping the most recent change per album', () => {
    const a = { version: 1 as const, items: { x: { score: 5, at: '2026-01-01T00:00:00Z' }, y: { score: 1, at: '2026-01-01T00:00:00Z' } } };
    const b = { version: 1 as const, items: { x: { score: 9, at: '2026-02-01T00:00:00Z' }, y: { score: 2, at: '2025-01-01T00:00:00Z' }, z: { score: 7, at: '2026-01-01T00:00:00Z' } } };
    const m = mergeRatings(a, b);
    expect(m.items.x!.score).toBe(9);
    expect(m.items.y!.score).toBe(1);
    expect(m.items.z!.score).toBe(7);
  });
});
