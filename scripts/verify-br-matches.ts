/**
 * Re-checks every Brazilian album against the store with the current matching rules and reports
 * albums whose saved tracklist does not belong to the edition the rules pick now (e.g. "Elis" saved
 * for "Elis & Tom"). Read-only: fix the flagged ranks with `--redo`.
 *
 *   ITUNES_COUNTRY=BR npx tsx scripts/verify-br-matches.ts > report.txt
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ALBUMS_BR } from '../src/data/albums';
import { norm, rankCollections } from '../src/net/match';
import { discography, tracklist } from './lib/itunes';
import type { AlbumContent } from '../src/types';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const ALIASES: Record<string, { collectionId?: number; artist?: string; title?: string }> = JSON.parse(readFileSync(here('./data/store-aliases-br.json'), 'utf8'));
const first = (credit: string) => {
  const base = credit.replace(/\s*\(.*\)\s*$/, '').trim();
  const f = base.split(/,\s*|\s+e\s+/)[0]!.trim();
  return f.length >= 4 ? f : base;
};
const key = (t: string) => norm(t.replace(/\s*[([].*?[)\]]/g, ''));

let flagged = 0;
for (const a of ALBUMS_BR) {
  const alias = ALIASES[String(a.rank)] ?? {};
  if (alias.collectionId) continue;
  const saved = (JSON.parse(readFileSync(here(`../src/data/content/${a.id}.json`), 'utf8')) as AlbumContent).tracks.map((t) => key(t.title));
  if (!saved.length) continue;
  const like = { title: alias.title ?? a.title, artist: alias.artist ?? a.artist, year: a.year };
  let cands = rankCollections(await discography(like.artist), like);
  if (!cands.length && !alias.artist && first(a.artist) !== a.artist) cands = rankCollections(await discography(first(a.artist)), { ...like, artist: first(a.artist) });
  const pick = cands[0];
  if (!pick?.collectionId) continue;
  // A store edition whose name is only the START of the title ("Roberto Carlos" for
  // "Roberto Carlos em Ritmo de Aventura") is usually another album, even with a matching tracklist.
  const name = norm(pick.collectionName), title = norm(like.title);
  if (name !== title && !name.startsWith(title)) {
    flagged++;
    console.log(`#${a.rank}\t${a.title}\tSHORT NAME: ${pick.collectionName} (${pick.releaseDate?.slice(0, 4)}, id ${pick.collectionId})`);
    continue;
  }
  const now = (await tracklist(pick.collectionId)).map((t) => key(t.trackName ?? ''));
  const overlap = saved.filter((t) => now.includes(t)).length / saved.length;
  if (overlap < 0.5) {
    flagged++;
    console.log(`#${a.rank}\t${a.title}\tsaved: ${saved.slice(0, 3).join(' / ')}\tnow: ${pick.collectionName} (${pick.releaseDate?.slice(0, 4)}, id ${pick.collectionId})`);
  }
}
console.log(`verify: ${flagged} albums flagged`);
