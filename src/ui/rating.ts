import type { Album } from '../types';
import type { Ratings } from '../ratings';
import { REVIEW_MAX, formatScore, scoreBucket, verdict } from '../ratings';
import { rarityForRank } from '../rarity';
import { track, yesNo } from '../analytics';
import { h } from './dom';
import { setCardScore } from './card';

/**
 * "Sua nota": 0–10 in half points + an optional short review, saved on every change.
 * Only for albums the player owns (spying shows nothing). The card on the page gets a live sticker.
 */
export function ratingPanel(album: Album, ratings: Ratings, card: HTMLElement): HTMLElement {
  const rarity = rarityForRank(album.rank);
  const current = ratings.get(album.id);
  let score: number | null = current?.score ?? null;

  const big = h('span', { class: 'rate__score', 'aria-hidden': 'true' });
  const word = h('span', { class: 'rate__verdict' });
  const range = h('input', {
    class: 'rate__range',
    type: 'range',
    min: '0',
    max: '10',
    step: '0.5',
    value: String(score ?? 5),
    'aria-label': `Sua nota para ${album.title}, de 0 a 10`,
  });
  const minus = h('button', { class: 'rate__step', type: 'button', 'aria-label': 'Meio ponto a menos' }, '−');
  const plus = h('button', { class: 'rate__step', type: 'button', 'aria-label': 'Meio ponto a mais' }, '+');
  const review = h('textarea', {
    class: 'rate__review',
    rows: '3',
    maxlength: String(REVIEW_MAX),
    placeholder: 'Sua resenha em poucas linhas (opcional). Só você vê, a menos que compartilhe.',
    'aria-label': 'Sua resenha',
  });
  review.value = current?.review ?? '';
  const counter = h('span', { class: 'rate__count', 'aria-hidden': 'true' });
  const status = h('span', { class: 'rate__status', role: 'status', 'aria-live': 'polite' });
  const clear = h('button', { class: 'linklike rate__clear', type: 'button' }, 'Apagar nota');

  let reportTimer = 0;
  let statusTimer = 0;
  const report = () => {
    clearTimeout(reportTimer);
    reportTimer = window.setTimeout(() => {
      const r = ratings.get(album.id);
      if (r) track('rate_album', { content_id: album.id, rarity: rarity.id, score_bucket: scoreBucket(r.score), has_review: yesNo(!!r.review) });
    }, 1500);
  };

  function paint(saved = false) {
    const unset = score === null;
    panel.classList.toggle('is-unset', unset);
    big.textContent = unset ? '—' : formatScore(score!);
    word.textContent = unset ? 'Arraste para dar sua nota' : verdict(score!);
    range.setAttribute('aria-valuetext', unset ? 'sem nota' : `${formatScore(score!)} de 10, ${verdict(score!)}`);
    review.disabled = unset;
    review.placeholder = unset ? 'Dê uma nota primeiro para escrever sua resenha.' : 'Sua resenha em poucas linhas (opcional). Só você vê, a menos que compartilhe.';
    counter.textContent = `${review.value.length}/${REVIEW_MAX}`;
    clear.hidden = unset;
    setCardScore(card, score ?? undefined);
    if (saved) {
      status.textContent = 'Salvo ✓';
      status.classList.add('is-on');
      clearTimeout(statusTimer);
      statusTimer = window.setTimeout(() => status.classList.remove('is-on'), 1400);
    }
  }

  const commit = (next: number) => {
    const r = ratings.set(album.id, next, review.value);
    if (!r) return;
    score = r.score;
    range.value = String(score);
    big.classList.remove('is-bump');
    void big.offsetWidth; // restart the stamp animation
    big.classList.add('is-bump');
    paint(true);
    report();
  };

  range.addEventListener('input', () => commit(Number(range.value)));
  minus.addEventListener('click', () => commit((score ?? 5.5) - 0.5));
  plus.addEventListener('click', () => commit((score ?? 4.5) + 0.5));

  let reviewTimer = 0;
  review.addEventListener('input', () => {
    counter.textContent = `${review.value.length}/${REVIEW_MAX}`;
    clearTimeout(reviewTimer);
    reviewTimer = window.setTimeout(() => {
      if (score === null) return;
      ratings.set(album.id, score, review.value);
      paint(true);
      report();
    }, 450);
  });

  clear.addEventListener('click', () => {
    ratings.remove(album.id);
    score = null;
    review.value = '';
    range.value = '5';
    paint();
    status.textContent = 'Nota apagada';
  });

  const panel = h(
    'section',
    { class: 'rate clip', 'aria-label': 'Sua nota' },
    h('h2', { class: 'section-label' }, 'Sua nota'),
    h('div', { class: 'rate__head' }, big, h('span', { class: 'rate__of', 'aria-hidden': 'true' }, '/10'), word),
    h('div', { class: 'rate__control' }, minus, range, plus),
    h('div', { class: 'rate__ticks', 'aria-hidden': 'true' }, h('span', {}, '0'), h('span', {}, '5'), h('span', {}, '10')),
    review,
    h('div', { class: 'rate__foot' }, counter, status, clear),
  );
  paint();
  return panel;
}

/** Share text addition: "Minha nota: 8,5/10 — “review”". */
export function ratingShareLine(ratings: Ratings, albumId: string): string {
  const r = ratings.get(albumId);
  if (!r) return '';
  return ` Minha nota: ${formatScore(r.score)}/10${r.review ? ` — “${r.review}”` : ''}.`;
}
