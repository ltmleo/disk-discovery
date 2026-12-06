export type RarityId = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

/** Which ranking an album belongs to: Rolling Stone 500 (2020) or the Brazilian 500 (Discoteca Básica, 2022). */
export type ListId = 'rs' | 'br';

export interface Track {
  title: string;
  /** Short story / trivia about the track. Optional: not every track needs one. */
  note?: string;
}

export interface Album {
  /** Stable slug, used as storage key and in URLs. Never change once published. */
  id: string;
  /** Ranking the album comes from; absent = 'rs' (the original Rolling Stone dataset). */
  list?: ListId;
  /** Position on its list (1–500): Rolling Stone 2020, or Discoteca Básica 2022 for list 'br'. */
  rank: number;
  title: string;
  artist: string;
  year: number;
  /** Record label. Empty for the Brazilian list (the source table has no label column). */
  label: string;
  /** From the store when imported; absent if the album was not found there. */
  genre?: string;
  /** MusicBrainz release-group MBID. When absent, resolved at runtime and cached. */
  mbid?: string;
  /** Spotify album ID. When absent, the link falls back to a Spotify search. */
  spotifyId?: string;
  /** Track whose preview plays on reveal. Must match a title in the content's `tracks`. */
  previewTrack?: string;
  /** One-line hook shown on the card. Editorial: absent until someone writes it. */
  tagline?: string;
}

/**
 * Editorial content, kept out of the main bundle: one JSON per album in
 * src/data/content/, fetched only when its detail page (or a likely visit) needs it.
 */
export interface AlbumContent {
  /** Paragraphs. Editorial: absent until the album's story is written. */
  history?: string[];
  trivia?: string[];
  /**
   * Text drafted by AI from the listed sources, not reviewed yet: the album page shows a warning.
   * Delete the flag after reviewing the text by hand.
   */
  aiDraft?: boolean;
  /** Where the facts come from (e.g. the album's Wikipedia article). */
  sources?: string[];
  tracks: Track[];
}
