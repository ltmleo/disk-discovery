import { describe, expect, it } from 'vitest';
import { decodeBackup, encodeBackup } from './backup';
import { mergeCollections } from './collection';

const snap = {
  collection: { version: 1 as const, pulls: 4, entries: { 'abbey-road': { count: 2, firstAt: '2026-01-02T00:00:00.000Z' }, blue: { count: 1, firstAt: '2026-01-03T00:00:00.000Z' } } },
  ratings: { version: 1 as const, items: { blue: { score: 9.5, review: 'Lindo, triste, perfeito.', at: '2026-01-04T00:00:00.000Z' } } },
};

describe('backup codes', () => {
  it('round-trips collection and ratings', async () => {
    const code = await encodeBackup(snap);
    expect(code).toMatch(/^DD1z?\./);
    expect(await decodeBackup(code)).toEqual(snap);
  });

  it('finds the code inside a link or surrounding text', async () => {
    const code = await encodeBackup(snap);
    const out = await decodeBackup(`olha meu backup: https://ltmleo.github.io/disk-discovery/app/#${code} valeu`);
    expect(out.ratings.items.blue!.score).toBe(9.5);
  });

  it('rejects garbage with a readable message', async () => {
    await expect(decodeBackup('oi')).rejects.toThrow(/código de backup/);
    await expect(decodeBackup('DD1.@@@')).rejects.toThrow();
    await expect(decodeBackup('DD1.' + btoa('{"v":1').replace(/=+$/, ''))).rejects.toThrow(/incompleto/);
  });
});

describe('mergeCollections', () => {
  it('keeps the union, the higher count, the earliest date and never lowers pulls', () => {
    const a = { version: 1 as const, pulls: 10, entries: { x: { count: 3, firstAt: '2026-02-01T00:00:00Z' } } };
    const b = { version: 1 as const, pulls: 2, entries: { x: { count: 1, firstAt: '2026-01-01T00:00:00Z' }, y: { count: 1, firstAt: '2026-01-05T00:00:00Z' } } };
    const m = mergeCollections(a, b);
    expect(m.entries.x).toEqual({ count: 3, firstAt: '2026-01-01T00:00:00Z' });
    expect(m.entries.y!.count).toBe(1);
    expect(m.pulls).toBe(10);
  });
});
