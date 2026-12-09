import type { Album } from '../types';
import type { Collection } from '../collection';
import type { Ratings } from '../ratings';
import { REVIEW_MAX, formatScore, scoreBucket, verdict } from '../ratings';
import { ALBUM_BY_ID } from '../data/albums';
import { rarityForRank } from '../rarity';
import { artCandidates, resolveArt } from '../cover';
import { track, yesNo } from '../analytics';
import { href, navigate } from '../router';
import * as sfx from '../audio/sfx';
import { h, prefersReducedMotion, ransom } from './dom';
import { haptic } from './haptics';
import { angleDelta, angleOf, MAX_ANGLE, pointerAngle, scoreAt } from './dial';

/* ---------------- Album page: summary + entry point ---------------- */

/** Set when the player opens the rating screen from the album page, so leaving it goes back in history. */
let openedFromAlbum = false;
/** Album just saved: its page plays the stamp once on return. */
let justRated: string | null = null;

/**
 * "Sua nota" on the album page: read-only (stamp, verdict, review) plus a button to the rating
 * screen. Only for owned albums; spying shows nothing.
 */
export function ratingSummary(album: Album, ratings: Ratings): HTMLElement {
  const r = ratings.get(album.id);
  const fresh = justRated === album.id;
  justRated = null;
  const open = h(
    'a',
    { class: `btn ${r ? '' : 'btn--primary '}rate-sum__open`, href: href.rate(album.id), 'data-source': 'album' },
    h('span', { class: 'rate-sum__icon', 'aria-hidden': 'true' }),
    r ? 'Mudar nota' : 'Dar sua nota',
  );
  open.addEventListener('click', () => (openedFromAlbum = true));
  return h(
    'section',
    { class: `rate-sum clip${r ? '' : ' is-unset'}`, 'aria-label': 'Sua nota' },
    h('h2', { class: 'section-label' }, 'Sua nota'),
    r
      ? h(
          'div',
          { class: 'rate-sum__head' },
          h('span', { class: `rate__score${fresh ? ' is-bump' : ''}` }, formatScore(r.score)),
          h('span', { class: 'rate__of', 'aria-hidden': 'true' }, '/10'),
          h('span', { class: 'rate__verdict' }, verdict(r.score)),
        )
      : h('p', { class: 'rate-sum__empty' }, 'Você ainda não deu nota para este disco. Gire o vinil e diga o que achou.'),
    r?.review ? h('blockquote', { class: 'rate-sum__review' }, `“${r.review}”`) : null,
    open,
  );
}

/* ---------------- Rating screen (/disco/<id>/nota/) ---------------- */

/**
 * Full screen for rating an owned album: turn the record (two turns = 0 → 10, a detent every
 * half point), write an optional review, and confirm with "Salvar". Nothing is stored until
 * then: leaving the screen discards the changes.
 */
export function renderRateView(id: string, collection: Collection, ratings: Ratings): HTMLElement {
  const album = ALBUM_BY_ID.get(id);
  const fromAlbum = openedFromAlbum;
  openedFromAlbum = false;
  if (!album || !collection.has(album.id)) {
    return h(
      'section',
      { class: 'view view--locked' },
      h('h1', { class: 'headline' }, ransom('???')),
      h('p', { class: 'clip clip--note' }, 'Só dá para dar nota aos discos da sua coleção. Abra pacotes para encontrá-los.'),
      h('a', { class: 'btn btn--primary', href: href.pack() }, 'Abrir pacote'),
    );
  }

  const rarity = rarityForRank(album.rank);
  const saved = ratings.get(album.id);
  let score: number | null = saved?.score ?? null;
  // Unrated records start half way, so both directions are open from the first touch.
  let angle = angleOf(score ?? 5);

  const leave = () => {
    sfx.scratchEnd();
    if (fromAlbum) history.back();
    else navigate(href.album(album.id), { replace: true });
  };

  /* --- the record --- */
  const label = h('div', { class: 'vinyl__label' }, h('span', { class: 'vinyl__initials' }, initials(album.title)));
  mountCover(album, label);
  const vinyl = h(
    'div',
    {
      class: 'vinyl',
      role: 'slider',
      tabindex: '0',
      'aria-valuemin': '0',
      'aria-valuemax': '10',
      'aria-label': `Sua nota para ${album.title}: gire o disco no sentido horário para subir`,
    },
    h('div', { class: 'vinyl__grooves', 'aria-hidden': 'true' }),
    label,
    h('div', { class: 'vinyl__hole', 'aria-hidden': 'true' }),
  );
  const ring = h('div', { class: 'deck__ring', 'aria-hidden': 'true' });
  const deck = h('div', { class: 'deck' }, ring, vinyl);

  const big = h('span', { class: 'rate__score', 'aria-hidden': 'true' });
  const word = h('span', { class: 'rate__verdict' });
  const minus = h('button', { class: 'rate__step', type: 'button', 'aria-label': 'Meio ponto a menos' }, '−');
  const plus = h('button', { class: 'rate__step', type: 'button', 'aria-label': 'Meio ponto a mais' }, '+');

  const review = h('textarea', {
    class: 'rate__review',
    rows: '4',
    maxlength: String(REVIEW_MAX),
    'aria-label': 'Seu comentário',
  });
  review.value = saved?.review ?? '';
  const counter = h('span', { class: 'rate__count', 'aria-hidden': 'true' });
  const save = h('button', { class: 'btn btn--primary rate__save', type: 'button' }, 'Salvar');
  const cancel = h('button', { class: 'btn rate__cancel', type: 'button' }, 'Cancelar');
  const remove = h('button', { class: 'linklike rate__clear', type: 'button', hidden: !saved }, 'Apagar nota');

  const setAngle = (a: number, snap: boolean) => {
    angle = a;
    vinyl.classList.toggle('is-snapping', snap && !prefersReducedMotion());
    vinyl.style.setProperty('--turn', `${a}deg`);
  };

  function paint() {
    const unset = score === null;
    view.classList.toggle('is-unset', unset);
    big.textContent = unset ? '—' : formatScore(score!);
    word.textContent = unset ? 'Gire o disco' : verdict(score!);
    ring.style.setProperty('--p', String((score ?? 0) / 10));
    vinyl.setAttribute('aria-valuenow', String(score ?? 5));
    vinyl.setAttribute('aria-valuetext', unset ? 'sem nota' : `${formatScore(score!)} de 10, ${verdict(score!)}`);
    review.placeholder = 'Seu comentário em poucas linhas (opcional). Só você vê, a menos que compartilhe.';
    counter.textContent = `${review.value.length}/${REVIEW_MAX}`;
    save.disabled = unset;
    minus.disabled = score === 0;
    plus.disabled = score === 10;
  }

  /** New score from any input; feedback only when it actually changes. */
  const change = (next: number) => {
    if (next === score) return;
    score = next;
    haptic(5);
    sfx.tick();
    big.classList.remove('is-bump');
    void big.offsetWidth; // restart the stamp animation
    big.classList.add('is-bump');
    paint();
  };

  const stepBy = (d: number) => {
    sfx.unlock();
    const next = Math.min(10, Math.max(0, (score ?? 5) + d));
    if (next !== score) sfx.scratchStroke(d > 0 ? 1 : -1);
    change(next);
    setAngle(angleOf(next), true);
  };
  minus.addEventListener('click', () => stepBy(-0.5));
  plus.addEventListener('click', () => stepBy(0.5));

  vinyl.addEventListener('keydown', (e) => {
    const steps: Record<string, number> = { ArrowRight: 0.5, ArrowUp: 0.5, ArrowLeft: -0.5, ArrowDown: -0.5, PageUp: 1, PageDown: -1 };
    const step = steps[e.key];
    if (step !== undefined) stepBy(step);
    else if (e.key === 'Home') stepBy(-(score ?? 5));
    else if (e.key === 'End') stepBy(10 - (score ?? 5));
    else return;
    e.preventDefault();
  });

  /* --- turning by hand --- */
  let drag: { id: number; last: number; t: number; cx: number; cy: number; r: number } | null = null;
  vinyl.addEventListener('pointerdown', (e) => {
    if (drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const box = vinyl.getBoundingClientRect();
    const cx = box.left + box.width / 2;
    const cy = box.top + box.height / 2;
    drag = { id: e.pointerId, last: pointerAngle(cx, cy, e.clientX, e.clientY), t: e.timeStamp, cx, cy, r: Math.hypot(e.clientX - cx, e.clientY - cy) };
    vinyl.setPointerCapture(e.pointerId);
    vinyl.classList.add('is-held');
    sfx.unlock();
    sfx.scratchStart();
    e.preventDefault();
  });
  vinyl.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const a = pointerAngle(drag.cx, drag.cy, e.clientX, e.clientY);
    const d = angleDelta(drag.last, a);
    const dt = Math.max(1, e.timeStamp - drag.t);
    drag.last = a;
    drag.t = e.timeStamp;
    const next = Math.min(MAX_ANGLE, Math.max(0, angle + d));
    // Against the stop (0 or 10) the record holds still and goes quiet.
    // Scratch like a DJ's hand on the record: clockwise plays forward, back plays reversed,
    // faster turns pitch up. Linear speed at the finger (px/ms), boosted: turning a dial is
    // slower than yanking the pack strip, and the scratch only gets bright above ~1 px/ms.
    sfx.scratchMove(next === angle ? 0 : (2.5 * (((d * Math.PI) / 180) * Math.max(60, drag.r))) / dt);
    setAngle(next, false);
    change(scoreAt(next));
  });
  const release = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    vinyl.classList.remove('is-held');
    sfx.scratchEnd();
    setAngle(angleOf(score ?? 5), true); // settle into the detent
  };
  vinyl.addEventListener('pointerup', release);
  vinyl.addEventListener('pointercancel', release);

  /* --- review + confirm --- */
  review.addEventListener('input', () => (counter.textContent = `${review.value.length}/${REVIEW_MAX}`));
  review.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !save.disabled) save.click();
  });

  save.addEventListener('click', () => {
    if (score === null) return;
    const r = ratings.set(album.id, score, review.value);
    if (!r) return;
    track('rate_album', { content_id: album.id, rarity: rarity.id, score_bucket: scoreBucket(r.score), has_review: yesNo(!!r.review) });
    sfx.stamp();
    haptic([10, 40, 20]);
    justRated = album.id;
    leave();
  });
  cancel.addEventListener('click', leave);
  remove.addEventListener('click', () => {
    if (!confirm('Apagar sua nota e seu comentário deste disco?')) return;
    ratings.remove(album.id);
    leave();
  });

  const back = h('a', { class: 'back-link', href: href.album(album.id) }, '← Voltar ao disco');
  back.addEventListener('click', (e) => {
    if (!fromAlbum) return;
    e.preventDefault();
    leave();
  });

  void sfx.prepareRecord();
  const view = h(
    'section',
    { class: `view view--rate detail--${rarity.id}` },
    back,
    h('p', { class: 'kicker' }, `${album.artist} · ${album.year}`),
    h('h1', { class: 'rate-view__title' }, album.title),
    h('div', { class: 'rate__head' }, big, h('span', { class: 'rate__of', 'aria-hidden': 'true' }, '/10'), word),
    h('div', { class: 'rate__dial' }, minus, deck, plus),
    h('p', { class: 'rate__hint' }, 'Gire no sentido horário para subir a nota, anti-horário para descer. Duas voltas vão de 0 a 10.'),
    h('label', { class: 'rate__label' }, h('span', { class: 'section-label' }, 'Comentário'), review),
    h('div', { class: 'rate__foot' }, counter, remove),
    h('div', { class: 'rate__actions' }, cancel, save),
  );
  setAngle(angle, false);
  paint();
  return view;
}

/** Share text addition: "Minha nota: 8,5/10 — “review”". */
export function ratingShareLine(ratings: Ratings, albumId: string): string {
  const r = ratings.get(albumId);
  if (!r) return '';
  return ` Minha nota: ${formatScore(r.score)}/10${r.review ? ` — “${r.review}”` : ''}.`;
}

function initials(title: string): string {
  return title
    .split(/\s+/)
    .slice(0, 3)
    .map((w) => w[0])
    .join('');
}

/** The cover becomes the record's centre label (initials stay as the fallback). */
function mountCover(album: Album, label: HTMLElement): void {
  const mount = (urls: string[]) => {
    const [url, ...rest] = urls;
    if (!url) return;
    const img = h('img', { alt: '', decoding: 'async', referrerpolicy: 'no-referrer', draggable: 'false' });
    img.addEventListener('load', () => label.classList.add('is-loaded'), { once: true });
    img.addEventListener('error', () => (img.remove(), mount(rest)), { once: true });
    img.src = url;
    label.append(img);
  };
  const known = artCandidates(album, 300);
  if (known.length) mount(known);
  else void resolveArt(album, 300, 'high').then(mount);
}
