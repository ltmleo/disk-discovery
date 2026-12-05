import type { Album } from '../types';
import { listOf } from '../data/albums';
import podcast from '../data/podcast.json';
import { track } from '../analytics';
import { h } from './dom';

/**
 * Spontaneous recommendation (no partnership) of the podcast Discoteca Básica and of the book
 * "Os 500 maiores álbuns brasileiros de todos os tempos", whose vote is our Brasil 500 list.
 * Links only to official pages: the podcast site (also the list's official page, per Wikipedia)
 * and Apple Podcasts episodes (scripts/podcast-episodes.ts).
 */
const SITE = 'https://podcastdiscotecabasica.com/';
const LIST_PAGE = 'https://podcastdiscotecabasica.com/top10/';
const SHOW = 'https://podcasts.apple.com/br/podcast/discoteca-b%C3%A1sica/id1530449093';

const EPISODES = podcast as Record<string, { episode: string; url: string; date: string }>;

export const episodeFor = (id: string) => EPISODES[id];

export function podcastBox(album: Album): HTMLElement | null {
  const ep = EPISODES[album.id];
  const br = listOf(album) === 'br';
  if (!ep && !br) return null;

  const out = (href: string, label: string, kind: 'episode' | 'site' | 'list' | 'show') =>
    h(
      'a',
      {
        class: 'btn promo__btn',
        href,
        target: '_blank',
        rel: 'noopener',
        onclick: () => track('podcast_click', { kind, content_id: album.id }),
      },
      label,
    );

  return h(
    'aside',
    { class: `promo clip${br ? ' promo--br' : ''}`, 'aria-label': 'Discoteca Básica' },
    h('span', { class: 'promo__tape', 'aria-hidden': 'true' }),
    br
      ? h(
          'p',
          { class: 'promo__lead' },
          h('b', {}, `#${album.rank} dos 500 maiores álbuns brasileiros`),
          ', na votação de 162 especialistas organizada pelo podcast ',
          h('i', {}, 'Discoteca Básica'),
          '. A lista completa, com um texto sobre cada disco, está no livro ',
          h('i', {}, 'Os 500 maiores álbuns brasileiros de todos os tempos'),
          ' (Ricardo Alexandre e outros, Jambô, 2022).',
        )
      : null,
    ep
      ? h(
          'p',
          { class: 'promo__ep' },
          '🎧 O ',
          h('i', {}, 'Discoteca Básica'),
          ` tem um episódio inteiro sobre este disco: “${ep.episode}”.`,
        )
      : null,
    h(
      'div',
      { class: 'promo__actions' },
      ep ? out(ep.url, '🎧 Ouvir o episódio', 'episode') : out(SHOW, '🎧 Ouvir o podcast', 'show'),
      br ? out(LIST_PAGE, '📖 A lista e o livro', 'list') : out(SITE, 'Conhecer o podcast', 'site'),
    ),
    h('p', { class: 'promo__fine' }, 'Indicação do Disk Discovery: não temos ligação com o podcast nem com a editora.'),
  );
}
