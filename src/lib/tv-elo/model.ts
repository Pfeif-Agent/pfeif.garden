// tv-elo rating model: Weng–Lin Thurstone–Mosteller (τ = 0) rebuilt by replaying the vote log, Monte-Carlo top-K
// probabilities, confidence-first no-repeat pairing, the stop rule and a monotone progress number.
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

// Stop rule B: after ≥40 votes, the expected number of the shown top 10 outside the true top 15 is ≤ 1; or 150 votes.
export function readiness(r: Map<number, R>, s: Map<number, Stat>, votes: number) {
  const ids = ranked(r), n = ids.length, K = topK(n);
  const E = ids.slice(0, K).reduce((acc, id) => acc + (1 - s.get(id)!.p15), 0);
  const E0 = K * (1 - 15 / n);
  const cert = E0 > 1 ? Math.min(1, Math.max(0, (E0 - E) / (E0 - 1))) : Math.min(1, votes / 40);
  const ready = (votes >= 40 && E <= 1) || votes >= 150;
  // Certainty can't outrun the 40-vote floor, and the bar only reaches 100% when Ready.
  return { ready, progress: ready ? 1 : Math.min(0.99, Math.max(Math.min(cert, votes / 40), votes / 150)) };
}

export const pairKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);

// Confidence = how much of the starting doubt about a show's side of the top-10 line is gone, 0–1. The baseline is the
// pool's own odds (10 of 100 → 10%, 10 of 55 → 18%), so an unvoted show is 0 and it rises as votes push P(top 10) to 0 or 1.
// Settled at 0.5: with the full pool, that's P(top 10) ≤ 5% or ≥ 95%.
export const confidence = (s: Stat, n: number) => Math.min(1, Math.max(0, 1 - Math.min(s.p10, 1 - s.p10) / (topK(n) / n)));
export const SETTLED = 0.5;

// `recent` is every pair dealt so far, oldest first. A show counts as "just seen" until every other unsettled show
// has had a turn: it stays out for |unsettled| / 2 deals (two shows per deal), and never comes back to back.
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

// Phase 1: the least-confident unsettled show meets the closest-rated unsettled show that hasn't had its turn.
// Phase 2, once every show is settled (≥95%): neighbours in the top K+2 with the most uncertain outcome, to pin the order.
export function nextPair(r: Map<number, R>, s: Map<number, Stat>, recent: [number, number][], cool: Set<string>): [number, number] | null {
  const ids = ranked(r);
  if (ids.length < 2) return null;
  const conf = (i: number) => confidence(s.get(i)!, ids.length), sd = (i: number) => Math.sqrt(r.get(i)!.s2);
  const unsettled = ids.filter((i) => conf(i) < SETTLED).sort((a, b) => conf(a) - conf(b) || sd(b) - sd(a));
  const last = new Set(recent.at(-1) ?? []);
  const flip = (a: number, b: number): [number, number] => (Math.random() < 0.5 ? [a, b] : [b, a]);

  if (unsettled.length) {
    let fresh = freshOf(unsettled, recent, Math.floor(unsettled.length / 2));
    if (fresh.length < 2) fresh = unsettled.filter((i) => !last.has(i));
    if (fresh.length) {
      const a = fresh[0];
      const b = nearest(r, a, fresh.length > 1 ? fresh : ids.filter((i) => !last.has(i)), cool);
      if (b !== null) return flip(a, b);
    }
  }

  const K = topK(ids.length), m = (i: number) => r.get(i)!.mu;
  const top = ids.slice(0, K + 2).filter((i) => !last.has(i));
  const pairs = top.slice(1).map((b, k) => [top[k], b] as [number, number])
    .filter(([a, b]) => !cool.has(pairKey(a, b)))
    .sort(([a, b], [c, d]) => Math.abs(m(a) - m(b)) / Math.hypot(sd(a), sd(b)) - Math.abs(m(c) - m(d)) / Math.hypot(sd(c), sd(d)));
  if (pairs.length) return flip(...pairs[0]);
  const rest = ids.filter((i) => !last.has(i));
  return rest.length >= 2 ? flip(rest[0], rest[1]) : flip(ids[0], ids[1]);
}

// After "haven't seen": keep the survivor and give it the closest-rated opponent that hasn't just been seen.
export function counterpart(r: Map<number, R>, s: Map<number, Stat>, survivor: number, recent: [number, number][], cool: Set<string>): number | null {
  const ids = ranked(r).filter((i) => i !== survivor);
  if (!ids.length) return null;
  const unsettled = ids.filter((i) => confidence(s.get(i)!, ids.length + 1) < SETTLED);
  const fresh = freshOf(unsettled, recent, Math.floor(unsettled.length / 2));
  const last = new Set<number>(recent.at(-1) ?? []);
  const notLast = ids.filter((i) => !last.has(i));
  return nearest(r, survivor, fresh.length ? fresh : notLast.length ? notLast : ids, cool);
}
