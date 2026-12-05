import type { RarityId } from '../types';
import frameCommon from '../assets/art/frame-common.webp';
import frameUncommon from '../assets/art/frame-uncommon.webp';
import frameRare from '../assets/art/frame-rare.webp';
import frameEpic from '../assets/art/frame-epic.webp';
import frameLegendary from '../assets/art/frame-legendary.webp';
import foilRare from '../assets/art/foil-rare.webp';
import foilEpic from '../assets/art/foil-epic.webp';
import foilLegendary from '../assets/art/foil-legendary.webp';
import back from '../assets/art/back.webp';
import foilBack from '../assets/art/foil-back.webp';
import packBody from '../assets/art/pack-body.webp';
import foilPack from '../assets/art/foil-pack.webp';
import packStrip from '../assets/art/pack-strip.webp';
import packBodyBr from '../assets/art/pack-body-br.webp';
import foilPackBr from '../assets/art/foil-pack-br.webp';
import packStripBr from '../assets/art/pack-strip-br.webp';
import type { ListId } from '../types';

/*
 * Card art comes from packages/assets in disk-discovery-system (collage kit + compositor),
 * exported at web size by scripts/export_web.py. Frames have a transparent cover window;
 * foil masks are alpha = "metal" (gold/silver), so the shine only lands where there is foil.
 *
 * Layout of every frame (fractions of the 5:7 card), identical across rarities:
 *   cover window x .12–.88, y .119–.662 · title plate x .12–.88, y .676–.9 · rank badge (.797, .843)
 */
export const FRAME: Record<RarityId, string> = {
  common: frameCommon,
  uncommon: frameUncommon,
  rare: frameRare,
  epic: frameEpic,
  legendary: frameLegendary,
};

/** Common and uncommon are matte: no metal, no mask. */
export const FOIL: Partial<Record<RarityId, string>> = {
  rare: foilRare,
  epic: foilEpic,
  legendary: foilLegendary,
};

export const BACK = back;
export const FOIL_BACK = foilBack;
export const PACK_BODY = packBody;
export const PACK_STRIP = packStrip;
export const FOIL_PACK = foilPack;

/** One wrapper per collection: the Brazilian pack is the same collage in green, yellow and blue. */
export const PACK_ART: Record<ListId, { body: string; strip: string; foil: string }> = {
  rs: { body: packBody, strip: packStrip, foil: foilPack },
  br: { body: packBodyBr, strip: packStripBr, foil: foilPackBr },
};

/** Torn-paper scraps in the collage palette (pack tear, reveal burst). */
export const SCRAP_COLORS = ['#d73c32', '#deaf37', '#3ca0c8', '#181412', '#f7eee2', '#be9669', '#b08528'];

/** Warm the shared images so the first card/pack paints without a pop. */
export function warmArt(): void {
  for (const src of [...Object.values(FRAME), BACK, PACK_BODY, PACK_STRIP, packBodyBr, packStripBr]) {
    const img = new Image();
    img.decoding = 'async';
    img.src = src;
  }
}
