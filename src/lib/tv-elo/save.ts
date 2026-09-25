// Saved games (decided in tv-elo #10). A save is versioned and records the title at each rank.
// - Older formats are converted by MIGRATIONS; anything unreadable starts a fresh game with a notice, never silently.
// - If the show list changed, votes and removals are kept only for ranks whose title still matches.
// - Saves never expire; only Start over resets.
import { fresh, redeal, settle, type GameState, type Pair } from './game.ts';

export const SAVE_KEY = 'tv-elo-game';
export const SAVE_VERSION = 2;
const RESET_NOTICE = 'We updated the game and couldn’t keep your saved votes, so this is a fresh start.';

type ShowRef = { rank: number; title: string };
type Save = { v: number; titles: Record<string, string>; game: GameState };

// MIGRATIONS[n] turns a version-n save into a version-(n+1) save. Add one whenever the format changes.
const MIGRATIONS: Record<number, (save: Save) => Save> = {
  // v2: progress now measures the whole list, not the top 10. Keep every vote; recompute progress from scratch.
  1: (save) => ({ ...save, v: 2, game: isGame(save.game) ? settle({ ...save.game, progress: 0 }) : save.game }),
};

export function serialize(game: GameState, shows: ShowRef[]): string {
  const save: Save = { v: SAVE_VERSION, titles: Object.fromEntries(shows.map((s) => [s.rank, s.title])), game };
  return JSON.stringify(save);
}

export type Loaded = { game: GameState; notice: string | null };

export function restore(raw: string | null, shows: ShowRef[]): Loaded {
  const ranks = shows.map((s) => s.rank);
  if (raw === null) return { game: fresh(ranks), notice: null };
  const reset = { game: fresh(ranks), notice: RESET_NOTICE };

  let save: Save;
  try { save = JSON.parse(raw); } catch { return reset; }
  if (!save || typeof save.v !== 'number' || save.v > SAVE_VERSION) return reset;
  try {
    while (save.v < SAVE_VERSION) {
      const migrate = MIGRATIONS[save.v];
      if (!migrate) return reset;
      save = migrate(save);
    }
  } catch { return reset; }
  if (!isGame(save.game) || !save.titles || typeof save.titles !== 'object') return reset;

  return { game: reconcile(save.game, save.titles, shows), notice: null };
}

// Keep only what still refers to the same show; add shows that are new to the list.
function reconcile(game: GameState, titles: Record<string, string>, shows: ShowRef[]): GameState {
  const now = new Map(shows.map((s) => [s.rank, s.title]));
  const same = (r: number) => titles[r] !== undefined && now.get(r) === titles[r];
  const changed = shows.some((s) => !same(s.rank)) || Object.keys(titles).some((r) => !now.has(Number(r)));
  if (!changed) return game;

  const kept = game.order.filter(same);
  const added = shows.map((s) => s.rank).filter((r) => !kept.includes(r));
  const next: GameState = {
    ...game,
    order: [...kept, ...added],
    votes: game.votes.filter(([w, l]) => same(w) && same(l)),
    removed: game.removed.filter(same),
    dealt: game.dealt.filter((d) => d.key.split('-').map(Number).every(same)),
    progress: 0,
  };
  return redeal(settle(next));
}

const isRank = (x: unknown) => Number.isInteger(x);
const isPair = (x: unknown): x is Pair => Array.isArray(x) && x.length === 2 && x.every(isRank);

function isGame(g: unknown): g is GameState {
  if (!g || typeof g !== 'object') return false;
  const s = g as GameState;
  return Array.isArray(s.order) && s.order.every(isRank)
    && Array.isArray(s.votes) && s.votes.every(isPair)
    && Array.isArray(s.removed) && s.removed.every(isRank)
    && Array.isArray(s.dealt) && s.dealt.every((d) => d && typeof d.key === 'string' && typeof d.at === 'number')
    && (s.pair === null || isPair(s.pair))
    && typeof s.pairId === 'number' && typeof s.progress === 'number' && typeof s.readySeen === 'boolean'
    && Array.isArray(s.log);
}
