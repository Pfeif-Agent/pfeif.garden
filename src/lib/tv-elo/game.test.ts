// Run: pnpm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import shows from '../../data/tv-elo/shows.json' with { type: 'json' };
import { act, countsOf, fresh, ratingsOf, type GameState } from './game.ts';
import { isSettled, MIN_VOTES, placeConfidence, readiness, replay, stats } from './model.ts';

// A simulated player with a hidden taste who hasn't seen about 45% of shows.
function play(maxVotes: number) {
  const taste = new Map(shows.map((s) => [s.rank, Math.random() * 3]));
  const seen = new Map(shows.map((s) => [s.rank, Math.random() < 0.55]));
  let st: GameState = fresh(shows.map((s) => s.rank));
  const frames: { st: GameState; after: 'vote' | 'unseen' }[] = [];
  let readyAt = -1;
  for (let guard = 0; guard < 4 * maxVotes && st.pair && st.votes.length < maxVotes; guard++) {
    const [a, b] = st.pair;
    if (!seen.get(a) || !seen.get(b)) { st = act.unseen(st, seen.get(a) ? 1 : 0); frames.push({ st, after: 'unseen' }); continue; }
    st = act.pick(st, taste.get(a)! + Math.random() - 0.5 > taste.get(b)! + Math.random() - 0.5 ? 0 : 1);
    frames.push({ st, after: 'vote' });
    const r = ratingsOf(st);
    if (readyAt < 0 && readiness(r, stats(r), st.votes.length).ready) readyAt = st.votes.length;
  }
  return { frames, readyAt, st };
}

test('one unlucky loss does not settle a show', () => {
  const ids = Array.from({ length: 100 }, (_, i) => i + 1);
  const r = replay([[2, 1]], ids, new Set(ids));
  assert.equal(isSettled(placeConfidence(stats(r).get(1)!, 100), 1), false);
});

test(`no show is settled before ${MIN_VOTES} votes of its own, however lopsided`, () => {
  const ids = Array.from({ length: 100 }, (_, i) => i + 1);
  const votes: [number, number][] = Array.from({ length: MIN_VOTES - 1 }, (_, k) => [k + 2, 1]);
  const r = replay(votes, ids, new Set(ids));
  assert.equal(isSettled(placeConfidence(stats(r).get(1)!, 100), MIN_VOTES - 1), false);
});

test('after a vote, neither show comes straight back', () => {
  const { frames } = play(80);
  for (let k = 1; k < frames.length; k++) {
    if (frames[k].after !== 'vote') continue;
    const before = frames[k - 1].st.pair!, now = frames[k].st.pair;
    if (now) assert.ok(!now.some((r) => before.includes(r)), `vote ${frames[k].st.votes.length}: ${before} then ${now}`);
  }
});

test('whole-list progress never goes backwards; the top 10 is ready by 150 votes', () => {
  const { frames, readyAt } = play(150);
  for (let k = 1; k < frames.length; k++) assert.ok(frames[k].st.progress >= frames[k - 1].st.progress);
  assert.ok(readyAt > 0 && readyAt <= 150, `top 10 ready at ${readyAt}`);
});

test(`over a long game every seen show gets at least ${MIN_VOTES} votes`, () => {
  const { st } = play(300);
  const counts = countsOf(st), active = st.order.filter((r) => !st.removed.includes(r));
  const short = active.filter((r) => (counts.get(r) ?? 0) < MIN_VOTES);
  assert.deepEqual(short, [], `${short.length} of ${active.length} shows under ${MIN_VOTES} votes after ${st.votes.length}`);
});
