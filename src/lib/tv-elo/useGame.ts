// The React face of the tv-elo engine: game state saved per visitor in localStorage (rules in save.ts).
import { useCallback, useEffect, useMemo, useState } from 'react';
import shows from '../../data/tv-elo/shows.json';
import { act, autoplay, countsOf, fresh, ratingsOf, type GameState, type Side } from './game.ts';
import { placeConfidence, ranked, readiness, stats, type R } from './model.ts';
import { restore, SAVE_KEY, serialize } from './save.ts';

export type Show = { rank: number; title: string; years: string };
export const SHOWS = shows as Show[];
export const byRank = new Map(SHOWS.map((s) => [s.rank, s]));

// lo–hi is the show's likely place (10th–90th percentile); conf is how sure the game is of it (0–1).
export type Row = { rank: number; show: Show; r: R; lo: number; hi: number; conf: number; votes: number };

function load() {
  let raw: string | null = null;
  try { raw = localStorage.getItem(SAVE_KEY); } catch { /* storage unavailable: play without saving */ }
  return restore(raw, SHOWS);
}

export function useGame() {
  const [{ initial, notice: loadNotice }] = useState(() => { const l = load(); return { initial: l.game, notice: l.notice }; });
  const [s, set] = useState<GameState>(initial);
  const [notice, setNotice] = useState<string | null>(loadNotice);
  useEffect(() => { try { localStorage.setItem(SAVE_KEY, serialize(s, SHOWS)); } catch { /* storage unavailable */ } }, [s]);

  const derived = useMemo(() => {
    const r = ratingsOf(s), st = stats(r), counts = countsOf(s), n = r.size;
    const rows: Row[] = ranked(r).map((id) => {
      const { lo, hi } = st.get(id)!;
      return { rank: id, show: byRank.get(id)!, r: r.get(id)!, lo, hi, conf: placeConfidence(st.get(id)!, n), votes: counts.get(id) ?? 0 };
    });
    return { rows, ready: readiness(r, st, s.votes.length).ready };
  }, [s.votes, s.removed, s.order]);

  return {
    ...s, ...derived,
    pool: derived.rows.map((x) => x.rank),
    notice,
    dismissNotice: useCallback(() => setNotice(null), []),
    pick: useCallback((side: Side) => set((st) => act.pick(st, side)), []),
    skip: useCallback(() => set((st) => act.skip(st)), []),
    unseen: useCallback((side: Side) => set((st) => act.unseen(st, side)), []),
    restore: useCallback((rank: number) => set((st) => act.restore(st, rank)), []),
    ackReady: useCallback(() => set((st) => act.ackReady(st)), []),
    // The shows in either possible next matchup (one per way this vote could go), for preloading posters.
    upcoming: useCallback(() => [act.pick(s, 0).pair, act.pick(s, 1).pair].flatMap((p) => p ?? []), [s]),
    // Start over: the only way a saved game is reset.
    reset: useCallback(() => set(fresh(SHOWS.map((x) => x.rank))), []),
    autoplay: import.meta.env.DEV ? (n: number) => set((st) => autoplay(st, n)) : undefined,
  };
}

export type Game = ReturnType<typeof useGame>;
