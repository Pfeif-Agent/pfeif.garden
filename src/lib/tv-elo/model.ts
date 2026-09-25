// tv-elo rating model: Weng–Lin Thurstone–Mosteller (τ = 0) rebuilt by replaying the vote log, Monte-Carlo top-K
// probabilities, place-confidence no-repeat pairing over the whole list, the Top 10 milestone and whole-list progress.
const BETA = 1, SIGMA0 = 2, KAPPA = 1e-4;
export type R = { mu: number; s2: number };

function erf(x: number) { // Abramowitz–Stegun 7.1.26
  const s = Math.sign(x); x = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * x);
  return s * (1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x));
}
const Phi = (x: number) => 0.5 * (1 + erf(x / Math.SQRT2));
const phi = (x: number) => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);

function update(w: R, l: R) {
  const c = Math.sqrt(w.s2 + l.s2 + 2 * BETA * BETA);
  const t = (w.mu - l.mu) / c;
  const v = t < -5 ? -t : phi(t) / Phi(t), W = v * (v + t);
  w.mu += (w.s2 / c) * v; l.mu -= (l.s2 / c) * v;
  w.s2 *= Math.max(1 - Math.sqrt(w.s2) / c * w.s2 / (c * c) * W, KAPPA);
  l.s2 *= Math.max(1 - Math.sqrt(l.s2) / c * l.s2 / (c * c) * W, KAPPA);
}

// `order` is the game's shuffled tie-break order; votes touching a show not in `active` are ignored.
export function replay(votes: [number, number][], order: number[], active: Set<number>) {
  const r = new Map<number, R>(order.filter((id) => active.has(id)).map((id) => [id, { mu: 0, s2: SIGMA0 ** 2 }]));
  for (const [a, b] of votes) if (r.has(a) && r.has(b)) update(r.get(a)!, r.get(b)!);
  return r;
}

export const ranked = (r: Map<number, R>) => [...r.keys()].sort((a, b) => r.get(b)!.mu - r.get(a)!.mu);
export const topK = (n: number) => Math.max(1, Math.min(10, n - 1));

function mulberry32(seed: number) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export type Stat = { p10: number; p15: number; lo: number; hi: number };

// ~200 posterior draws; seeded so the numbers don't jitter between renders.
export function stats(r: Map<number, R>, draws = 200): Map<number, Stat> {
  const ids = [...r.keys()], rand = mulberry32(1234);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  const ranks = new Map(ids.map((id) => [id, [] as number[]]));
  for (let d = 0; d < draws; d++) {
    const sample = ids.map((id) => ({ id, v: r.get(id)!.mu + Math.sqrt(r.get(id)!.s2) * gauss() }));
    sample.sort((a, b) => b.v - a.v).forEach((x, i) => ranks.get(x.id)!.push(i + 1));
  }
  return new Map(ids.map((id) => {
    const rs = ranks.get(id)!.sort((a, b) => a - b);
    return [id, { p10: rs.filter((x) => x <= 10).length / draws, p15: rs.filter((x) => x <= 15).length / draws, lo: rs[Math.floor(draws * 0.1)], hi: rs[Math.floor(draws * 0.9)] }];
  }));
}

// The Top 10 milestone (unlocks the Reveal). Stop rule B: after ≥40 votes, the expected number of the shown top 10
// outside the true top 15 is ≤ 1; or 150 votes as a fallback so nobody waits forever for the Reveal.
export function readiness(r: Map<number, R>, s: Map<number, Stat>, votes: number) {
  const ids = ranked(r), K = topK(ids.length);
  const E = ids.slice(0, K).reduce((acc, id) => acc + (1 - s.get(id)!.p15), 0);
  return { ready: (votes >= 40 && E <= 1) || votes >= 150 };
}

export const pairKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);

// Place confidence: how sure the game is of a show's place in the whole list, 0–1. It compares the show's likely-rank
// range (10th–90th percentile) with the range when nothing is known (every order equally likely: ~80% of the pool).
// No votes → 0; pinned to one spot → 1.
export const placeConfidence = (s: Stat, n: number) => (n < 3 ? 1 : Math.min(1, Math.max(0, 1 - (s.hi - s.lo) / (0.8 * (n - 1)))));

// A show is settled only with at least MIN_VOTES votes of its own (so one unlucky matchup can't bench it) and a
// likely-rank range narrow enough. SETTLED = 0.5 won a simulation against 0.6 and 0.7 (56 seen shows, 12 players):
// every show settled by a median 235 votes, and whole-list rank correlation reached 0.83 at 250 votes and 0.90 at 400.
export const MIN_VOTES = 5;
export const SETTLED = 0.5;
export const isSettled = (conf: number, votes: number) => votes >= MIN_VOTES && conf >= SETTLED;

// Whole-list progress, 0–1: each show's way toward settled (votes and confidence both count), averaged over the pool.
export function listProgress(r: Map<number, R>, s: Map<number, Stat>, counts: Map<number, number>) {
  const ids = [...r.keys()];
  if (ids.length < 2) return 1;
  const each = (i: number) => Math.min(1, (counts.get(i) ?? 0) / MIN_VOTES) * Math.min(1, placeConfidence(s.get(i)!, ids.length) / SETTLED);
  return ids.reduce((acc, i) => acc + each(i), 0) / ids.length;
}

// Votes each active show has taken part in (votes touching a removed show don't count, as in replay).
export function voteCounts(votes: [number, number][], active: Set<number>) {
  const c = new Map<number, number>();
  for (const [a, b] of votes) if (active.has(a) && active.has(b)) { c.set(a, (c.get(a) ?? 0) + 1); c.set(b, (c.get(b) ?? 0) + 1); }
  return c;
}

// `recent` is every pair dealt so far, oldest first. A show counts as "just seen" for the last `turns` deals.
function freshOf(ids: number[], recent: [number, number][], turns: number) {
  const seen = new Set(recent.slice(-Math.max(1, turns)).flat());
  return ids.filter((i) => !seen.has(i));
}

// Nearest rating first (the most informative, least lopsided matchup), skipping cooled pairs where possible.
function nearest(r: Map<number, R>, a: number, cands: number[], cool: Set<string>) {
  const m = (i: number) => r.get(i)!.mu;
  const by = cands.filter((c) => c !== a).sort((x, y) => Math.abs(m(x) - m(a)) - Math.abs(m(y) - m(a)));
  return by.find((c) => !cool.has(pairKey(a, c))) ?? by[0] ?? null;
}

type Pairing = { r: Map<number, R>; s: Map<number, Stat>; counts: Map<number, number>; recent: [number, number][]; cool: Set<string> };

function unsettledOf({ r, s, counts }: Pairing, ids: number[], n: number) {
  const conf = (i: number) => placeConfidence(s.get(i)!, n), votes = (i: number) => counts.get(i) ?? 0;
  return ids.filter((i) => !isSettled(conf(i), votes(i))).sort((a, b) => conf(a) - conf(b) || votes(a) - votes(b));
}

// Phase 1: the least-confident unsettled show meets the closest-rated unsettled show that hasn't had its turn; a show
// returns only after every other unsettled show has appeared (|unsettled| / 2 deals), and never back to back.
// Phase 2, once every show is settled: neighbours anywhere in the list with the most uncertain outcome, preferring
// shows that haven't been on screen lately, to sharpen the whole order.
export function nextPair(p: Pairing): [number, number] | null {
  const { r, recent, cool } = p;
  const ids = ranked(r);
  if (ids.length < 2) return null;
  const sd = (i: number) => Math.sqrt(r.get(i)!.s2), m = (i: number) => r.get(i)!.mu;
  const last = new Set(recent.at(-1) ?? []);
  const flip = (a: number, b: number): [number, number] => (Math.random() < 0.5 ? [a, b] : [b, a]);

  const unsettled = unsettledOf(p, ids, ids.length);
  if (unsettled.length) {
    let fresh = freshOf(unsettled, recent, Math.floor(unsettled.length / 2));
    if (fresh.length < 2) fresh = unsettled.filter((i) => !last.has(i));
    if (fresh.length) {
      const a = fresh[0];
      const b = nearest(r, a, fresh.length > 1 ? fresh : ids.filter((i) => !last.has(i)), cool);
      if (b !== null) return flip(a, b);
    }
  }

  const rested = new Set(freshOf(ids, recent, Math.floor(ids.length / 4)));
  const doubt = ([a, b]: [number, number]) => Math.abs(m(a) - m(b)) / Math.hypot(sd(a), sd(b));
  const pairs = ids.slice(1).map((b, k) => [ids[k], b] as [number, number])
    .filter(([a, b]) => !last.has(a) && !last.has(b) && !cool.has(pairKey(a, b)))
    .sort((x, y) => Number(!(rested.has(x[0]) && rested.has(x[1]))) - Number(!(rested.has(y[0]) && rested.has(y[1]))) || doubt(x) - doubt(y));
  if (pairs.length) return flip(...pairs[0]);
  const rest = ids.filter((i) => !last.has(i));
  return rest.length >= 2 ? flip(rest[0], rest[1]) : flip(ids[0], ids[1]);
}

// After "haven't seen": keep the survivor and give it the closest-rated opponent that hasn't just been seen.
export function counterpart(p: Pairing, survivor: number): number | null {
  const { r, recent, cool } = p;
  const ids = ranked(r).filter((i) => i !== survivor);
  if (!ids.length) return null;
  const unsettled = unsettledOf(p, ids, ids.length + 1);
  const fresh = freshOf(unsettled, recent, Math.floor(unsettled.length / 2));
  const last = new Set<number>(recent.at(-1) ?? []);
  const notLast = ids.filter((i) => !last.has(i));
  return nearest(r, survivor, fresh.length ? fresh : notLast.length ? notLast : ids, cool);
}
