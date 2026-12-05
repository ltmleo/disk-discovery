import type { Album, ListId } from '../../types';
import { ALBUMS_BR } from '../albums-br';
import { LEGENDARY } from './legendary';
import { EPIC } from './epic';
import { RARE } from './rare';
import { UNCOMMON } from './uncommon';
import { COMMON } from './common';

/**
 * Source of ranks: Rolling Stone, "The 500 Greatest Albums of All Time" (2020 edition).
 * One file per rarity tier keeps diffs small as the dataset grows towards 500.
 */
export const ALBUMS: readonly Album[] = [...LEGENDARY, ...EPIC, ...RARE, ...UNCOMMON, ...COMMON].sort(
  (a, b) => a.rank - b.rank,
);

export { ALBUMS_BR };

/** Both lists. Ids are unique across lists (the importer suffixes "-br" on a clash). */
export const ALL_ALBUMS: readonly Album[] = [...ALBUMS, ...ALBUMS_BR];

export const ALBUM_BY_ID = new Map(ALL_ALBUMS.map((a) => [a.id, a]));

export const listOf = (a: Album): ListId => a.list ?? 'rs';

export const albumsOf = (list: ListId): readonly Album[] => (list === 'br' ? ALBUMS_BR : ALBUMS);
