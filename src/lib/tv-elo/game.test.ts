// Run: pnpm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import shows from '../../data/tv-elo/shows.json' with { type: 'json' };
import { act, fresh, ratingsOf, type GameState } from './game.ts';
import { readiness, stats } from './model.ts';

// A simulated player with a hidden taste who hasn't seen about 45% of shows.
function play(maxVotes = 150) {
  const taste = new Map(shows.map((s) => [s.rank, Math.random() * 3]));
  const seen = new Map(shows.map((s) => [s.rank, Math.random() < 0.55]));
  let st: GameState = fresh(shows.map((s) => s.rank));
  const frames: { st: GameState; after: 'vote' | 'unseen' }[] = [];
  let ready = false;
  for (let guard = 0; guard < 600 && st.pair && st.votes.length < maxVotes && !ready; guard++) {
    const [a, b] = st.pair;
    if (!seen.get(a) || !seen.get(b)) { st = act.unseen(st, seen.get(a) ? 1 : 0); frames.push({ st, after: 'unseen' }); continue; }
    st = act.pick(st, taste.get(a)! + Math.random() - 0.5 > taste.get(b)! + Math.random() - 0.5 ? 0 : 1);
    frames.push({ st, after: 'vote' });
    const r = ratingsOf(st);
    ready = readiness(r, stats(r), st.votes.length).ready;
  }
  return { frames, ready, st };
}

test('after a vote, neither show comes straight back', () => {
  const { frames } = play(80);
  for (let k = 1; k < frames.length; k++) {
    if (frames[k].after !== 'vote') continue;
    const before = frames[k - 1].st.pair!, now = frames[k].st.pair;
    if (now) assert.ok(!now.some((r) => before.includes(r)), `vote ${frames[k].st.votes.length}: ${before} then ${now}`);
  }
});

test('progress never goes backwards and stays below 100% until Ready', () => {
  const { frames, ready, st } = play();
  for (let k = 1; k < frames.length; k++) assert.ok(frames[k].st.progress >= frames[k - 1].st.progress);
  if (!ready) assert.ok(st.progress < 1);
  else assert.equal(st.progress, 1);
});

test('a game reaches Ready within the 150-vote cap', () => {
  const { st } = play();
  const r = ratingsOf(st);
  assert.ok(readiness(r, stats(r), st.votes.length).ready, `stopped at ${st.votes.length} votes without Ready`);
});
