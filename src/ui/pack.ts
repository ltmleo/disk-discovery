import type { Album } from '../types';
import type { Collection } from '../collection';
import { albumsOf } from '../data/albums';
import { LISTS, LIST_IDS, loadList, saveList } from '../lists';
import type { ListId } from '../types';
import { drawAlbum } from '../draw';
import { rarityForRank } from '../rarity';
import { renderCard, attachMotion, motionOf, stars } from './card';
import { PACK_ART, SCRAP_COLORS, warmArt } from './art';
import { enableGyro, recalibrateGyro } from './motion';
import { h, prefersReducedMotion, ransom, wait } from './dom';
import * as sfx from '../audio/sfx';
import { playPreview, prefetchPreview, stopPreview } from '../audio/preview';
import { preloadArt } from '../cover';
import { prefetchContent } from '../data/content';
import { href } from '../router';
import { shareButton, SITE_URL } from './share';
import { haptic } from './haptics';
import { loadPool, POOLS, poolAlbums, poolById, poolHint, savePool, type PoolId } from '../pool';
import { achievementsFor, setPlayerProfile, track, yesNo } from '../analytics';
import { installState, promptInstall, requestPersistence } from '../pwa';

type Phase = 'sealed' | 'tearing' | 'facedown' | 'revealed';

/** Timings per rarity: rarer cards build more anticipation before the flip is allowed. */
const SUSPENSE_MS: Record<string, number> = {
  common: 250,
  uncommon: 400,
  rare: 700,
  epic: 1100,
  legendary: 1600,
};

/**
 * A multi-turn flip ends at -360deg, visually identical to 0. Snap back to 0 with
 * transitions off, so later tilts start from a clean state.
 */
function settleFlip(card: HTMLElement) {
  card.classList.add('no-flip-transition');
  card.classList.remove('is-flipping');
  void card.offsetWidth; // commit the style change before re-enabling transitions
  requestAnimationFrame(() => card.classList.remove('no-flip-transition'));
}

/** Vibration on reveal, by rarity (ms on/off). */
const HAPTIC: Record<string, number[]> = {
  common: [15],
  uncommon: [20],
  rare: [30, 40, 30],
  epic: [40, 40, 60],
  legendary: [60, 50, 60, 50, 120],
};

/** Lets the reveal sting play out before the music fades in. */
const FANFARE_MS: Record<string, number> = {
  common: 300,
  uncommon: 400,
  rare: 600,
  epic: 900,
  legendary: 1600,
};


export function renderPackView(collection: Collection, onChange: () => void): HTMLElement {
  const stage = h('div', { class: 'stage', 'data-phase': 'sealed' });
  const status = h('p', { class: 'stage__status', 'aria-live': 'polite' });
  const actions = h('div', { class: 'stage__actions' });
  let pool: PoolId = loadPool();
  let list: ListId = loadList();
  const picker = h('details', { class: 'pool' });
  const intro = h('p', { class: 'clip clip--note' }, LISTS[list].intro);
  // Two collections, two packs: Rolling Stone 500 and Brasil 500 (Discoteca Básica).
  const switcher = h('div', { class: 'listswitch', role: 'group', 'aria-label': 'Qual coleção abrir' });
  const paintSwitch = () => {
    switcher.replaceChildren(
      ...LIST_IDS.map((id) =>
        h(
          'button',
          {
            class: `listswitch__btn listswitch__btn--${id}`,
            type: 'button',
            'aria-pressed': String(id === list),
            disabled: phase === 'tearing' || phase === 'facedown',
            onclick: () => {
              if (id === list || phase === 'tearing' || phase === 'facedown') return;
              list = id;
              saveList(list);
              track('select_list', { list });
              intro.textContent = LISTS[list].intro;
              view.dataset.list = list;
              mountPack();
            },
          },
          LISTS[id].name,
        ),
      ),
    );
  };
  const view = h(
    'section',
    { class: 'view view--pack' },
    h(
      'div',
      { class: 'pack-intro' },
      h('h1', { class: 'headline' }, ransom('ABRA UM DISCO')),
      switcher,
      intro,
    ),
    stage,
    status,
    actions,
    picker,
  );

  let phase: Phase = 'sealed';
  // The next pull is drawn as soon as the pack is shown, so its artwork and preview
  // download while the user is still looking at / tearing the pack.
  let next: { album: Album; art: Promise<string | null> } | null = null;

  const prepareNext = () => {
    const album = drawAlbum(poolAlbums(albumsOf(list), pool));
    next = { album, art: preloadArt(album, 600, 'high') };
    if (album.previewTrack) prefetchPreview(album, album.previewTrack);
  };

  const setPhase = (p: Phase) => {
    phase = p;
    stage.dataset.phase = p;
    paintSwitch();
  };
  view.dataset.list = list;

  function mountPack() {
    setPhase('sealed');
    void sfx.prepareRecord();
    prepareNext();
    warmArt();
    stage.removeAttribute('data-rarity');
    const old = stage.querySelector<HTMLElement>('.pack');
    if (old) motionOf(old)?.destroy();
    stage.replaceChildren(
      buildPack({
        list,
        pool: pool === 'all' ? null : poolById(pool).label,
        onGrip: () => {
          sfx.unlock();
          sfx.scratchStart();
          // The light leaking through the tear takes the rarity colour, like a booster's glow.
          stage.dataset.rarity = rarityForRank(next!.album.rank).id;
        },
        onScratch: (v) => sfx.scratchMove(v),
        onRelease: () => sfx.scratchEnd(),
        onProgress: () => haptic(6),
        onTear: () => void tear(),
      }),
    );
    // The pack sways and catches the light like the cards (foil on the crimp and gold rays).
    if (!prefersReducedMotion()) attachMotion(stage.querySelector<HTMLElement>('.pack')!, { idle: true, range: 7 });
    status.textContent = 'Arraste pela linha pontilhada para rasgar o pacote.';
    actions.replaceChildren(
      h('button', { class: 'btn btn--primary', type: 'button', onclick: () => void tear() }, 'Rasgar pacote'),
    );
  }

  async function tear() {
    if (phase !== 'sealed') return;
    setPhase('tearing');
    actions.replaceChildren();
    sfx.unlock();
    sfx.scratchEnd();
    sfx.tear();
    haptic([25, 30, 15]);
    stopPreview(300);

    const { album, art } = next!;
    // Likely next step is "Ler a história e avaliar": fetch its text while the card is revealed.
    prefetchContent(album.id);
    const rarity = rarityForRank(album.rank);
    const uniqueBefore = collection.uniqueCount;
    const sameRarityBefore = albumsOf(list).filter((a) => collection.has(a.id) && rarityForRank(a.rank).id === rarity.id).length;
    const { isNew, entry } = collection.add(album.id);
    onChange();

    track('open_pack', { rarity: rarity.id, new_card: yesNo(isNew), pool, list });
    for (const id of achievementsFor({ isNew, rarity: rarity.id, uniqueBefore, uniqueAfter: collection.uniqueCount, sameRarityBefore })) {
      track('unlock_achievement', { achievement_id: id });
    }
    if (isNew) setPlayerProfile(collection.uniqueCount);
    const pack = stage.querySelector<HTMLElement>('.pack')!;
    motionOf(pack)?.destroy();
    // On phones the tear button sits below the pack: bring the stage back into view for the reveal.
    const box = stage.getBoundingClientRect();
    if (box.top < 0 || box.bottom > innerHeight) stage.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' });
    pack.classList.add('is-torn');
    if (!prefersReducedMotion()) tearBits(pack);
    stage.dataset.rarity = rarity.id;
    status.textContent = 'Algo está saindo do pacote…';

    const reduced = prefersReducedMotion();
    // Let the strip fly off; if the art is still downloading, give it a little extra time
    // so the card comes out with its cover already painted.
    await Promise.all([wait(reduced ? 0 : 380), Promise.race([art, wait(1800)])]);

    // The card rises out of the opening (it sits behind the pack front), peeks out,
    // then the pack falls away and the card settles in the middle of the stage.
    const card = renderCard(album, { faceDown: true, size: 'lg' });
    const slot = h(
      'button',
      { class: 'reveal-slot', type: 'button', 'aria-label': 'Revelar disco', disabled: true },
      card,
    );
    stage.append(slot);
    if (!reduced) {
      slot.classList.add('is-rising');
      sfx.rustle();
      await wait(700);
      pack.classList.add('is-dropping');
      slot.classList.replace('is-rising', 'is-settling');
      sfx.whoosh();
      await wait(550);
      slot.classList.remove('is-settling');
    }
    pack.remove();
    setPhase('facedown');

    // Anticipation: the card back glows/shakes according to rarity before it can be flipped.
    card.classList.add('is-charging');
    const suspense = reduced ? 0 : SUSPENSE_MS[rarity.id] ?? 300;
    sfx.charge(rarity.id, suspense || 200);
    const sparks = reduced ? null : converge(stage, rarity.id, suspense, card);
    if (rarity.id === 'epic' || rarity.id === 'legendary') haptic([20, 120, 20, 90, 20, 60, 20]);
    await wait(suspense);
    card.classList.remove('is-charging');
    // From here until the tap: a calmer, endless version of the suspense (sound and motion).
    card.classList.add('is-waiting');
    sparks?.classList.add('is-calm');
    const stopMystery = sfx.mystery(rarity.id, () => card.isConnected && phase === 'facedown');
    slot.disabled = false;
    status.textContent = 'Toque na carta para revelar.';
    slot.focus({ preventScroll: true });

    slot.addEventListener(
      'click',
      () => {
        if (phase !== 'facedown') return;
        stopMystery();
        sparks?.remove();
        card.classList.remove('is-waiting');
        void reveal(slot, card, album, isNew, entry.count);
      },
      { once: true },
    );
  }

  async function reveal(slot: HTMLButtonElement, card: HTMLElement, album: Album, isNew: boolean, count: number) {
    setPhase('revealed');
    const rarity = rarityForRank(album.rank);
    track('reveal_card', { rarity: rarity.id, new_card: yesNo(isNew) });
    // Everything up to the first await runs inside the click gesture (autoplay rules).
    sfx.flip();
    sfx.impact(rarity.id);
    sfx.reveal(rarity.id);
    haptic(HAPTIC[rarity.id] ?? [15]);
    enableGyro(); // iOS asks for motion permission, which needs this click gesture
    recalibrateGyro();
    if (album.previewTrack) playPreview(album, album.previewTrack, { delayMs: FANFARE_MS[rarity.id], maxMs: 20_000, source: 'reveal' });
    card.classList.remove('is-facedown', 'is-emerging');
    card.classList.add('is-flipping');
    if (!prefersReducedMotion()) {
      burst(stage, rarity.id);
      if (rarity.id === 'epic' || rarity.id === 'legendary') quake(view, rarity.id);
    }

    // Legendary cards spin one and a half turns before settling (see .card--legendary.is-flipping).
    await wait(prefersReducedMotion() ? 0 : rarity.id === 'legendary' ? 1250 : 750);
    settleFlip(card);
    card.classList.remove('is-flipping');
    // Shine sweep across the freshly revealed card, then idle sway / gyroscope.
    attachMotion(card, { idle: true, gyro: true, range: 18 }).sweep();
    // One bright pass over the foil (the metal of the frame) on rare and up.
    if (!prefersReducedMotion() && ['rare', 'epic', 'legendary'].includes(rarity.id)) {
      card.classList.add('is-shining');
      setTimeout(() => card.classList.remove('is-shining'), 1300);
    }

    // Replace the button wrapper with a plain container so the revealed card isn't an inert button.
    const holder = h('div', { class: 'reveal-slot is-done' }, card);
    slot.replaceWith(holder);
    if (isNew) sfx.stamp();
    holder.append(
      isNew
        ? h('span', { class: 'stamp stamp--new' }, 'NOVO!')
        : h('span', { class: 'stamp stamp--dupe' }, `×${count}`),
    );

    status.textContent = `${rarity.label}! ${album.title}, de ${album.artist} (#${album.rank}).`;
    actions.replaceChildren(
      h('a', { class: 'btn btn--primary', href: href.album(album.id), 'data-source': 'reveal' }, 'Ler a história e avaliar'),
      shareButton({
        title: `${album.title} · ${album.artist}`,
        text: `Tirei ${stars(rarity.stars)} ${rarity.label} no Disk Discovery: ${album.title}, de ${album.artist} (#${album.rank} ${album.list === 'br' ? 'dos 500 maiores álbuns brasileiros' : 'dos 500 da Rolling Stone'})!`,
        // ?espiar: whoever opens the link can see the album without having pulled it.
        url: `${SITE_URL}disco/${album.id}/?espiar`,
        contentType: 'album',
        itemId: album.id,
      }),
      h('button', { class: 'btn', type: 'button', onclick: mountPack }, 'Abrir outro pacote'),
    );
    const nudge = keepNudge(collection.pulls);
    if (nudge) actions.after(nudge);
  }

  /*
   * Draw range: tucked away under a small toggle, since the normal game is "all 500".
   * Changing it while the pack is sealed re-draws that pack from the new range.
   */
  function renderPicker() {
    const summary = h('summary', { class: 'pool__summary' }, `Sorteio: ${poolById(pool).label}`);
    const chips = h(
      'div',
      { class: 'pool__chips', role: 'group', 'aria-label': 'De onde sai o disco' },
      ...POOLS.map((p) =>
        h(
          'button',
          {
            class: 'chip',
            type: 'button',
            'aria-pressed': String(p.id === pool),
            title: poolHint(p.id),
            onclick: () => {
              if (p.id === pool) return;
              pool = p.id;
              savePool(pool);
              track('select_pool', { pool });
              renderPicker();
              picker.open = true;
              if (phase === 'sealed') mountPack();
            },
          },
          p.label,
        ),
      ),
    );
    picker.replaceChildren(summary, chips, h('p', { class: 'pool__hint' }, poolHint(pool)));
  }

  renderPicker();
  mountPack();
  return view;
}

const NUDGE_KEY = 'disk-discovery:nudge-off';

/**
 * After the 3rd pull (then every 15), a note suggests installing the app or saving a backup,
 * since the collection only lives in this browser. "Agora não" hides it for good.
 */
function keepNudge(pulls: number): HTMLElement | null {
  let off = false;
  try {
    off = localStorage.getItem(NUDGE_KEY) === '1';
  } catch {
    /* storage blocked: show it */
  }
  const st = installState();
  if (off || st === 'installed' || pulls < 3 || (pulls - 3) % 15 !== 0) return null;
  void requestPersistence();
  const note = h(
    'div',
    { class: 'clip clip--note nudge', role: 'note' },
    h('p', {}, h('b', {}, 'Sua coleção fica só neste navegador. '), st === 'ios' ? 'Instale o app ou guarde um backup para não perder seus discos e suas notas.' : 'Instale o app ou guarde um backup para não perder nada.'),
  );
  const close = () => {
    try {
      localStorage.setItem(NUDGE_KEY, '1');
    } catch {
      /* ignore */
    }
    note.remove();
  };
  note.append(
    h(
      'div',
      { class: 'nudge__actions' },
      st === 'prompt'
        ? h('button', { class: 'btn btn--primary', type: 'button', onclick: () => void promptInstall('nudge').then((ok) => ok && note.remove()) }, '📲 Instalar')
        : h('a', { class: 'btn btn--primary', href: href.app() }, st === 'ios' ? '📲 Como instalar' : '💾 Guardar backup'),
      h('button', { class: 'linklike', type: 'button', onclick: close }, 'Agora não'),
    ),
  );
  return note;
}

interface PackHandlers {
  /** Which collection: picks the wrapper art. */
  list: ListId;
  /** Label of a restricted draw range, shown on the wrapper; null for the full list. */
  pool: string | null;
  /** First touch on the strip (unlock audio, pick the light colour). */
  onGrip: () => void;
  /** Called every few percent of drag progress (0..1). */
  onProgress: (progress: number) => void;
  /** Finger velocity along the strip in px/ms (signed): drives the live scratch. */
  onScratch: (velocity: number) => void;
  /** Finger lifted before the tear completed. */
  onRelease: () => void;
  onTear: () => void;
}

const TEAR_AT = 0.55;

function buildPack({ list, pool, onGrip, onProgress, onScratch, onRelease, onTear }: PackHandlers): HTMLElement {
  const art = PACK_ART[list];
  // Collage art (ui/art.ts): the strip has a foil crimp on top and a torn bottom edge that overlaps the body.
  const strip = h(
    'div',
    { class: 'pack__strip', 'aria-hidden': 'true' },
    h('img', { class: 'pack__img', src: art.strip, alt: '', draggable: 'false' }),
    h('span', { class: 'pack__scissors' }, '✂'),
  );
  const pack = h(
    'div',
    { class: `pack pack--${list}` },
    h(
      'div',
      { class: 'pack__tilt' },
      // Light leaking through the gap as the strip peels off.
      h('div', { class: 'pack__light', 'aria-hidden': 'true' }),
      h(
        'div',
        { class: 'pack__body' },
        h('img', { class: 'pack__img', src: art.body, alt: '', draggable: 'false' }),
        h('div', { class: 'pack__foil', 'aria-hidden': 'true', style: `--foil-mask:url("${art.foil}")` }),
        // The printed plate on the wrapper is left blank for the logo.
        h('div', { class: 'pack__logo' }, ransom(list === 'br' ? 'DISK DISCOVERY BRASIL' : 'DISK DISCOVERY')),
        h('div', { class: 'pack__sub' }, list === 'br' ? 'Booster · 1 disco brasileiro' : 'Booster · 1 disco'),
        pool ? h('span', { class: 'pack__pool' }, pool) : null,
        h('div', { class: 'pack__odds' }, 'de ★ a ★★★★★'),
      ),
      strip,
    ),
  );

  // Drag-to-tear along the top strip. Click on the button is the accessible fallback.
  let startX: number | null = null;
  let lastStep = 0;
  let lastX = 0;
  let lastT = 0;
  strip.addEventListener('pointerdown', (e) => {
    startX = e.clientX;
    lastX = e.clientX;
    lastT = e.timeStamp;
    lastStep = 0;
    strip.setPointerCapture(e.pointerId);
    pack.classList.add('is-gripped');
    onGrip();
  });
  strip.addEventListener('pointermove', (e) => {
    if (startX === null) return;
    // Hand speed on the "record": back-and-forth drags scratch before the strip gives way.
    const dt = Math.max(1, e.timeStamp - lastT);
    onScratch((e.clientX - lastX) / dt);
    lastX = e.clientX;
    lastT = e.timeStamp;
    const progress = Math.max(0, Math.min(1, Math.abs(e.clientX - startX) / strip.clientWidth / TEAR_AT));
    pack.style.setProperty('--tear', progress.toFixed(3));
    // A haptic tick every ~7% of the way, not on every pointer event.
    const step = Math.floor(progress * 14);
    if (step > lastStep) {
      lastStep = step;
      onProgress(progress);
    }
    if (progress >= 1) {
      startX = null;
      onTear();
    }
  });
  const cancel = () => {
    if (startX === null) return;
    startX = null;
    onRelease();
    pack.classList.remove('is-gripped');
    pack.style.setProperty('--tear', '0');
  };
  strip.addEventListener('pointerup', cancel);
  strip.addEventListener('pointercancel', cancel);
  return pack;
}

/** Paper bits shaken loose along the tear line when the strip comes off. */
function tearBits(pack: HTMLElement) {
  const bits = h('div', { class: 'pack__bits', 'aria-hidden': 'true' });
  for (let i = 0; i < 16; i++) {
    const x = 6 + Math.random() * 88;
    bits.append(
      h('span', {
        class: 'pack__bit',
        style: [
          `left:${x}%`,
          `--dx:${(x - 50) * 2.2 + (Math.random() * 40 - 20)}px`,
          `--up:${-40 - Math.random() * 70}px`,
          `--rot:${Math.random() * 540 - 270}deg`,
          `--c:${SCRAP_COLORS[i % SCRAP_COLORS.length]}`,
          `--w:${5 + Math.random() * 9}px`,
          `--h:${3 + Math.random() * 6}px`,
          `--d:${Math.random() * 0.12}s`,
        ].join(';'),
      }),
    );
  }
  pack.append(bits);
  setTimeout(() => bits.remove(), 1600);
}

/**
 * Charge FX while the face-down card builds up (rare and up), comic/collage style:
 *  - focus lines: tapered streaks behind the card, pulled in towards it like manga speed lines;
 *  - glints: four-point cut-paper sparkles popping on the card's edges.
 * Returned as one node so the caller can calm it down (is-calm) or remove it.
 */
function converge(stage: HTMLElement, rarity: string, ms: number, card: HTMLElement): HTMLElement | null {
  const lines = { rare: 18, epic: 28, legendary: 40 }[rarity];
  const glints = { rare: 4, epic: 6, legendary: 9 }[rarity] ?? 0;
  if (!lines || ms <= 0) return null;
  const fx = h('div', { class: `fx fx--${rarity} fx--charge`, 'aria-hidden': 'true' });
  const focus = h('div', { class: 'fx__focus' });
  for (let i = 0; i < lines; i++) {
    const angle = (i / lines) * 360 + Math.random() * (300 / lines);
    focus.append(
      h('span', {
        class: `fx__line${i % 3 === 0 ? ' fx__line--ink' : ''}`,
        style: [
          `--a:${angle}deg`,
          // Starts just outside the card's corners, so the streaks frame it instead of covering it.
          `--r:${200 + Math.random() * 60}px`,
          `--len:${70 + Math.random() * 110}px`,
          `--w:${4 + Math.random() * 7}px`,
          `--d:${(-Math.random() * 0.9).toFixed(2)}s`,
          `--t:${(0.55 + Math.random() * 0.35).toFixed(2)}s`,
        ].join(';'),
      }),
    );
  }
  const sparkle = h('div', {
    class: 'fx__glints',
    style: `width:${card.offsetWidth}px;height:${card.offsetHeight}px`,
  });
  for (let i = 0; i < glints; i++) {
    // A random point on the card's border (perimeter walk), slightly outside it.
    const [x, y] = perimeterPoint(Math.random());
    sparkle.append(
      h(
        'span',
        {
          class: 'fx__glint',
          style: [`left:${x}%`, `top:${y}%`, `--s:${18 + Math.random() * 18}px`, `--d:${((i / glints) * 1.4).toFixed(2)}s`].join(';'),
        },
        glintSvg(),
      ),
    );
  }
  fx.append(focus, sparkle);
  stage.append(fx);
  return fx;
}

/** u in [0,1) → point on a rectangle's outline, in % of its box (a little outside the edge). */
function perimeterPoint(u: number): [number, number] {
  const t = u * 4;
  const k = t % 1;
  const out = -3;
  if (t < 1) return [k * 100, out];
  if (t < 2) return [100 - out, k * 100];
  if (t < 3) return [(1 - k) * 100, 100 - out];
  return [out, (1 - k) * 100];
}

const SVG_NS = 'http://www.w3.org/2000/svg';
function glintSvg(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '-2 -2 28 28');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', 'M12 0C13 8 16 11 24 12C16 13 13 16 12 24C11 16 8 13 0 12C8 11 11 8 12 0Z');
  svg.append(path);
  return svg;
}

/** Jagged comic "POW" outline (clip-path polygon), a little irregular so it looks hand-cut. */
function powShape(points = 18): string {
  const pts: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2;
    const r = i % 2 ? 31 + Math.random() * 5 : 45 + Math.random() * 5;
    pts.push(`${(50 + r * Math.sin(a)).toFixed(1)}% ${(50 - r * Math.cos(a)).toFixed(1)}%`);
  }
  return `polygon(${pts.join(',')})`;
}

/** Screen shake on the biggest pulls. */
function quake(view: HTMLElement, rarity: string) {
  const cls = rarity === 'legendary' ? 'is-quake-lg' : 'is-quake';
  view.classList.remove('is-quake', 'is-quake-lg');
  void view.offsetWidth;
  view.classList.add(cls);
  setTimeout(() => view.classList.remove(cls), 700);
}

/** Rarity-scaled celebration: light rays from rare up, paper scraps from epic, flash for legendary. */
function burst(stage: HTMLElement, rarity: string) {
  const fx = h('div', { class: `fx fx--${rarity}`, 'aria-hidden': 'true' });
  if (rarity !== 'common') {
    // Comic burst behind the card: ink outline + rarity colour, same hand-cut shape.
    const shape = powShape();
    fx.append(h('div', { class: 'fx__pow', style: `--shape:${shape}` }, h('span', { class: 'fx__pow-ink' }), h('span', { class: 'fx__pow-fill' })));
  }
  if (['rare', 'epic', 'legendary'].includes(rarity)) fx.append(h('div', { class: 'fx__rays' }));
  if (rarity === 'legendary') fx.append(h('div', { class: 'fx__flash' }));

  const scraps = { common: 0, uncommon: 8, rare: 16, epic: 32, legendary: 60 }[rarity] ?? 0;
  for (let i = 0; i < scraps; i++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = 140 + Math.random() * 260;
    fx.append(
      h('span', {
        class: 'fx__scrap',
        style: [
          `--dx:${Math.cos(angle) * dist}px`,
          `--dy:${Math.sin(angle) * dist - 80}px`,
          `--rot:${Math.random() * 720 - 360}deg`,
          `--c:${SCRAP_COLORS[i % SCRAP_COLORS.length]}`,
          `--w:${6 + Math.random() * 14}px`,
          `--h:${4 + Math.random() * 10}px`,
          `--d:${Math.random() * 0.25}s`,
        ].join(';'),
      }),
    );
  }
  stage.append(fx);
  setTimeout(() => fx.remove(), 2600);
}
