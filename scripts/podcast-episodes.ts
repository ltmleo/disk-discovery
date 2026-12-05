/**
 * Episodes of the podcast Discoteca Básica (Ricardo Alexandre) that are about an album on one of
 * our lists, from Apple Podcasts (iTunes lookup, show id 1530449093). Written to
 * src/data/podcast.json as { albumId: { episode, url, date } } and shown on the album page.
 *
 *   npx tsx scripts/podcast-episodes.ts
 *
 * Episode names look like "T04E01: Clube da Esquina - Milton Nascimento & Lô Borges (1972)":
 * matched by title, then confirmed by year (±1) or artist.
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ALL_ALBUMS } from '../src/data/albums';
import { norm } from '../src/net/match';

const SHOW = 1530449093;
interface Episode {
  trackName?: string;
  trackViewUrl?: string;
  releaseDate?: string;
  wrapperType?: string;
}

const res = await fetch(`https://itunes.apple.com/lookup?id=${SHOW}&entity=podcastEpisode&limit=200&country=BR`);
const episodes = ((await res.json()) as { results: Episode[] }).results.filter((e) => e.wrapperType === 'podcastEpisode');

const out: Record<string, { episode: string; url: string; date: string }> = {};
const best: Record<string, number> = {}; // same-titled albums (Roberto Carlos 1970/1971): exact year wins
for (const e of episodes) {
  const name = e.trackName ?? '';
  // "T04E01: Título - Artista (1972)" / "EPISÓDIO ESPECIAL: Elis & Tom (1974) - Elis Regina e Tom Jobim"
  const body = name.replace(/^[^:]*:\s*/, '');
  const year = Number(/\((\d{4})\)/.exec(body)?.[1]) || null;
  const [rawTitle, ...rest] = body.split(/\s+[-–]\s+/);
  const title = norm((rawTitle ?? '').replace(/\(\d{4}\)/, '').replace(/\[.*?\]/, ''));
  const artist = norm(rest.join(' ').replace(/\(\d{4}\)|\[.*?\]/g, ''));
  if (!title || !e.trackViewUrl) continue;
  for (const a of ALL_ALBUMS) {
    if (norm(a.title) !== title) continue;
    const yearOk = year !== null && Math.abs(year - a.year) <= 1;
    const artistOk = !!artist && (norm(a.artist).includes(artist.split(' ')[0]!) || artist.includes(norm(a.artist).split(' ')[0]!));
    if (!yearOk && !artistOk) continue;
    const score = (year === a.year ? 4 : yearOk ? 2 : 0) + (artistOk ? 1 : 0);
    if ((best[a.id] ?? -1) >= score) continue;
    best[a.id] = score;
    out[a.id] = { episode: name.trim(), url: e.trackViewUrl.replace(/\?uo=\d+$/, ''), date: (e.releaseDate ?? '').slice(0, 10) };
  }
}
const path = fileURLToPath(new URL('../src/data/podcast.json', import.meta.url));
writeFileSync(path, `${JSON.stringify(out, null, 1)}\n`);
console.log(`podcast: ${episodes.length} episodes, ${Object.keys(out).length} albums matched`);
for (const [id, v] of Object.entries(out)) console.log(`  ${id} ← ${v.episode}`);
