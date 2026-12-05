/**
 * Single entry point for Google Analytics events (GA4 G-714QFE3V9G, loaded in index.html).
 *
 * Conventions (see the ltm-novo-site skill, references/analytics.md):
 * - page_view is automatic: real paths + enhanced measurement (history changes). Never sent here.
 * - snake_case names; GA recommended events where one fits (select_content, unlock_achievement).
 * - Parameter values are short enums/ids; never personal data or free text.
 * - window.gtag is optional: ad blockers remove it and the game must not break.
 * - Event parameters only show up in reports after a matching custom dimension exists in GA
 *   (rarity, new_card, source, enabled; user-scoped collection_tier).
 */
import type { ListId, RarityId } from './types';
import { RARITIES } from './rarity';

type YesNo = 'yes' | 'no';

export interface Events {
  /** Pack torn open (the pull is already decided). */
  /** `pool`: draw range picked under the pack ("all" = the normal full-list game). */
  open_pack: { rarity: RarityId; new_card: YesNo; pool: string; list: ListId };
  /** Outbound link to the Discoteca Básica podcast / list page (spontaneous recommendation). */
  podcast_click: { kind: 'episode' | 'site' | 'list' | 'show'; content_id: string };
  /** Collection picked above the pack (Rolling Stone 500 / Brasil 500). */
  select_list: { list: ListId };
  /** Draw range changed in the picker under the pack. */
  select_pool: { pool: string };
  /** Face-down card flipped. */
  reveal_card: { rarity: RarityId; new_card: YesNo };
  /** Album detail page opened. GA recommended event. */
  select_content: { content_type: 'album'; content_id: string; rarity: RarityId; source: string };
  /** Card picked up in the gallery (zoom view). */
  inspect_card: { content_id: string; rarity: RarityId };
  /** A preview actually started playing (blocked/unavailable previews are not counted). */
  play_preview: { content_id: string; rarity: RarityId; source: 'reveal' | 'tracklist' | 'inspect' };
  toggle_spy: { enabled: YesNo };
  /** A settled gallery search. The typed text is never sent (free text may contain personal data). */
  gallery_search: { has_results: YesNo };
  toggle_sound: { enabled: YesNo };
  /** Link shared. GA recommended event. */
  share: { method: 'web_share' | 'copy'; content_type: 'album' | 'site'; item_id: string };
  /** Personal rating saved (settled after editing). Never the review text. */
  rate_album: { content_id: string; rarity: RarityId; score_bucket: string; has_review: YesNo };
  /** Browser install dialog answered (Chrome/Android). */
  install_prompt: { outcome: 'accepted' | 'dismissed'; source: string };
  app_installed: Record<string, never>;
  /** Backup code exported / imported (counts only as coarse flags). */
  backup_export: { method: 'copy' | 'share' | 'file' };
  backup_import: { added_albums: YesNo; added_ratings: YesNo };
  /** Collection milestones and first card of each rarity. GA recommended event. */
  unlock_achievement: { achievement_id: string };
}

export function track<K extends keyof Events>(name: K, params: Events[K]): void {
  window.gtag?.('event', name, params);
}

export const yesNo = (b: boolean): YesNo => (b ? 'yes' : 'no');

/* ---------------- Player profile (user property) ---------------- */

/** Coarse buckets keep the dimension readable and avoid one value per collection size. */
export function collectionTier(unique: number): string {
  if (unique === 0) return '0';
  if (unique < 10) return '1-9';
  if (unique < 50) return '10-49';
  if (unique < 200) return '50-199';
  return '200+';
}

export function setPlayerProfile(unique: number): void {
  window.gtag?.('set', 'user_properties', { collection_tier: collectionTier(unique) });
}

/* ---------------- Achievements ---------------- */

export const MILESTONES = [10, 25, 50, 100, 250, 500] as const;

export interface PullOutcome {
  isNew: boolean;
  rarity: RarityId;
  /** Unique albums before / after this pull. */
  uniqueBefore: number;
  uniqueAfter: number;
  /** Unique albums of this pull's rarity owned before it. */
  sameRarityBefore: number;
}

/** Pure: which achievements a pull unlocks. Each can only fire once per collection. */
export function achievementsFor(o: PullOutcome): string[] {
  if (!o.isNew) return [];
  const out = MILESTONES.filter((m) => o.uniqueBefore < m && o.uniqueAfter >= m).map((m) => `collect_${m}`);
  if (o.sameRarityBefore === 0) out.push(`first_${o.rarity}`);
  return out;
}

/** Ids every achievement can take (for documentation / GA dimension values). */
export const ACHIEVEMENT_IDS = [...MILESTONES.map((m) => `collect_${m}`), ...RARITIES.map((r) => `first_${r.id}`)];
