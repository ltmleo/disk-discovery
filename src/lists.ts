import type { Album, ListId } from './types';
import { albumsOf, listOf } from './data/albums';

export interface ListInfo {
  id: ListId;
  /** Tab / pack name. */
  name: string;
  /** Headline under the pack. */
  intro: string;
  /** Source line on album pages. */
  source: string;
  /** Store front for covers and previews. */
  country: 'US' | 'BR';
}

export const LISTS: Record<ListId, ListInfo> = {
  rs: {
    id: 'rs',
    name: 'Rolling Stone 500',
    intro: 'Cada pacote traz 1 disco da lista dos 500 maiores álbuns da Rolling Stone (2020). Quanto mais alto no ranking, mais raro.',
    source: 'Ranking: Rolling Stone, “The 500 Greatest Albums of All Time” (2020). Capas: iTunes / Cover Art Archive.',
    country: 'US',
  },
  br: {
    id: 'br',
    name: 'Brasil 500',
    intro: 'Cada pacote traz 1 disco da lista dos 500 maiores álbuns brasileiros, eleitos por 162 especialistas no podcast Discoteca Básica (2022). Quanto mais alto no ranking, mais raro.',
    source: 'Ranking: “Os 500 maiores álbuns brasileiros de todos os tempos” (Ricardo Alexandre et al., Jambô, 2022), votação do podcast Discoteca Básica. Capas: iTunes.',
    country: 'BR',
  },
};

export const LIST_IDS: readonly ListId[] = ['rs', 'br'];
export const listInfo = (a: Album): ListInfo => LISTS[listOf(a)];
export { albumsOf, listOf };

const KEY = 'disk-discovery:list';

export function loadList(): ListId {
  try {
    return localStorage.getItem(KEY) === 'br' ? 'br' : 'rs';
  } catch {
    return 'rs';
  }
}

export function saveList(id: ListId): void {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    /* not remembered */
  }
}
