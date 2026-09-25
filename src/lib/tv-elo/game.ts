// tv-elo game state and actions, framework-free. The vote log is the source of truth: ratings are always rebuilt
// by replaying it (never patched in place), which is what makes "haven't seen", restore and save migration safe.
import { counterpart, listProgress, nextPair, pairKey, replay, stats, voteCounts } from './model.ts';

export type Side = 0 | 1;
export type Pair = [number, number];
export type GameEvent =
  | { kind: 'vote'; winner: number; loser: number }
  | { kind: 'unseen'; rank: number }
  | { kind: 'restore'; rank: number }
  | { kind: 'skip'; pair: Pair };

// Shows are identified by NYT rank. `votes` are [winner, loser]; `order` is the game's shuffled tie-break order.
export type GameState = {
  order: number[]; votes: Pair[]; removed: number[]; dealt: { key: string; at: number }[];
  pair: Pair | null; pairId: number; progress: number; readySeen: boolean; log: GameEvent[];
};

const shuffle = (xs: number[]) => { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const activeOf = (st: GameState) => new Set(st.order.filter((r) => !st.removed.includes(r)));
export const ratingsOf = (st: GameState) => replay(st.votes, st.order, activeOf(st));
const recentOf = (st: GameState) => st.dealt.map((d) => d.key.split('-').map(Number) as Pair);
const coolOf = (st: GameState) => new Set(st.dealt.filter((d) => d.at > st.votes.length - 12).map((d) => d.key));
export const countsOf = (st: GameState) => voteCounts(st.votes, activeOf(st));
const pairingOf = (st: GameState) => { const r = ratingsOf(st); return { r, s: stats(r), counts: countsOf(st), recent: recentOf(st), cool: coolOf(st) }; };
const pairOf = (st: GameState) => nextPair(pairingOf(st));

function deal(st: GameState, pair: Pair | null): GameState {
  return { ...st, pair, dealt: pair ? [...st.dealt, { key: pairKey(pair[0], pair[1]), at: st.votes.length }] : st.dealt };
}

// Whole-list progress (the pill) only moves forward: the stored value is the high-water mark.
export function settle(st: GameState): GameState {
  const r = ratingsOf(st);
  return { ...st, progress: Math.max(st.progress, listProgress(r, stats(r), countsOf(st))) };
}

// Deal a new pair when the current one is missing or names a show that's no longer active.
export function redeal(st: GameState): GameState {
  const active = activeOf(st);
  return st.pair && st.pair.every((r) => active.has(r)) ? st : deal(st, pairOf(st));
}

export function fresh(ranks: number[]): GameState {
  const st: GameState = { order: shuffle(ranks), votes: [], removed: [], dealt: [], pair: null, pairId: 0, progress: 0, readySeen: false, log: [] };
  return deal(st, pairOf(st));
}

export const act = {
  pick(st: GameState, side: Side): GameState {
    if (!st.pair) return st;
    const winner = st.pair[side], loser = st.pair[1 - side];
    const next = settle({ ...st, votes: [...st.votes, [winner, loser]], pairId: st.pairId + 1, log: [...st.log, { kind: 'vote', winner, loser }] });
    return deal(next, pairOf(next));
  },
  skip(st: GameState): GameState {
    if (!st.pair) return st;
    const next = { ...st, pairId: st.pairId + 1, log: [...st.log, { kind: 'skip' as const, pair: st.pair }] };
    return deal(next, pairOf(next));
  },
  // "Haven't seen": the show leaves the pool and the survivor stays on screen with a new opponent.
  unseen(st: GameState, side: Side): GameState {
    if (!st.pair) return st;
    const gone = st.pair[side], keep = st.pair[1 - side];
    const next = settle({ ...st, removed: [...st.removed, gone], log: [...st.log, { kind: 'unseen', rank: gone }] });
    const c = counterpart(pairingOf(next), keep);
    return deal(next, c === null ? null : side === 0 ? [c, keep] : [keep, c]);
  },
  restore(st: GameState, rank: number): GameState {
    const next = settle({ ...st, removed: st.removed.filter((r) => r !== rank), log: [...st.log, { kind: 'restore', rank }] });
    return next.pair ? next : deal(next, pairOf(next));
  },
  ackReady: (st: GameState): GameState => ({ ...st, readySeen: true }),
};

// Dev-only simulated player for playtesting: hidden taste plus noise, has seen about 55% of shows. One per page load.
const taste = new Map<number, number>(), seen = new Map<number, boolean>();
export function autoplay(st: GameState, n: number): GameState {
  for (const r of st.order) if (!taste.has(r)) { taste.set(r, Math.random() * 3); seen.set(r, Math.random() < 0.55); }
  const target = st.votes.length + n;
  for (let guard = 0; guard < 500 && st.pair && st.votes.length < target; guard++) {
    const [a, b] = st.pair;
    if (!seen.get(a)) st = act.unseen(st, 0);
    else if (!seen.get(b)) st = act.unseen(st, 1);
    else st = act.pick(st, taste.get(a)! + Math.random() - 0.5 > taste.get(b)! + Math.random() - 0.5 ? 0 : 1);
  }
  return st;
}
