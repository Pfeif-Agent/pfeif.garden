// Posters are hotlinked from TMDB's image CDN; only ids and paths are committed (scripts/tv-elo-tmdb.mjs).
import tmdb from '../../data/tv-elo/tmdb.json';

const shows = tmdb.shows as Record<string, { poster_path: string }>;
const BASE = 'https://image.tmdb.org/t/p/';

export const TMDB_FETCHED_AT = tmdb.fetched_at;

export const poster = (rank: number, size: 'w92' | 'w185' | 'w342' | 'w500' = 'w342') => {
  const path = shows[rank]?.poster_path;
  return path ? `${BASE}${size}${path}` : '';
};

// Cards are ~45% of a phone's width and at most 240px wide on desktop.
export const posterSrcSet = (rank: number) => `${poster(rank, 'w185')} 185w, ${poster(rank, 'w342')} 342w, ${poster(rank, 'w500')} 500w`;
export const CARD_SIZES = '(max-width: 520px) 45vw, 240px';

// Warm the browser cache so the next matchup's posters appear instantly.
export function preload(ranks: number[]) {
  for (const r of ranks) { const img = new Image(); img.sizes = CARD_SIZES; img.srcset = posterSrcSet(r); }
}
