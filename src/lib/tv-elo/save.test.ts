// Run: node --test --experimental-strip-types src/lib/tv-elo/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { act, fresh, type GameState } from './game.ts';
import { restore, serialize, SAVE_VERSION } from './save.ts';

const SHOWS = Array.from({ length: 20 }, (_, i) => ({ rank: i + 1, title: `Show ${i + 1}` }));
const ranks = (shows: { rank: number }[]) => shows.map((s) => s.rank).sort((a, b) => a - b);

function played(votes = 6): GameState {
  let st = fresh(ranks(SHOWS));
  st = act.unseen(st, 0);
  for (let i = 0; i < votes; i++) st = act.pick(st, (i % 2) as 0 | 1);
  return st;
}

test('no save starts a fresh game over every show, without a notice', () => {
  const { game, notice } = restore(null, SHOWS);
  assert.equal(notice, null);
  assert.deepEqual([...game.order].sort((a, b) => a - b), ranks(SHOWS));
  assert.equal(game.votes.length, 0);
  assert.ok(game.pair);
});

test('a saved game round-trips unchanged', () => {
  const st = played();
  const { game, notice } = restore(serialize(st, SHOWS), SHOWS);
  assert.equal(notice, null);
  assert.deepEqual(game, st);
});

test('the save records its version and the title at each rank', () => {
  const saved = JSON.parse(serialize(played(), SHOWS));
  assert.equal(saved.v, SAVE_VERSION);
  assert.equal(saved.titles['7'], 'Show 7');
});

for (const [name, raw] of [
  ['corrupt JSON', '{"v":1,'],
  ['an unrecognised shape', JSON.stringify({ hello: 'world' })],
  ['a save from a newer version', JSON.stringify({ v: SAVE_VERSION + 1, titles: {}, game: {} })],
  ['a v1 save with a broken game', JSON.stringify({ v: SAVE_VERSION, titles: {}, game: { votes: 'nope' } })],
] as const) {
  test(`${name} resets to a fresh game with a notice, never silently`, () => {
    const { game, notice } = restore(raw, SHOWS);
    assert.equal(typeof notice, 'string');
    assert.ok(notice!.length > 0);
    assert.equal(game.votes.length, 0);
    assert.deepEqual([...game.order].sort((a, b) => a - b), ranks(SHOWS));
  });
}

test('a list change keeps votes and removals only for ranks whose title still matches', () => {
  let st = fresh(ranks(SHOWS));
  st = { ...st, votes: [[1, 2], [3, 4], [5, 1], [2, 6]], removed: [4, 5, 9], pair: [7, 8] };
  const changed = SHOWS.map((s) => (s.rank === 5 ? { ...s, title: 'A corrected show' } : s));
  const { game, notice } = restore(serialize(st, SHOWS), changed);
  assert.equal(notice, null);
  assert.deepEqual(game.votes, [[1, 2], [3, 4], [2, 6]]);
  assert.deepEqual(game.removed, [4, 9]);
  assert.ok(game.order.includes(5), 'the corrected show joins the game unvoted');
  assert.deepEqual(game.pair, [7, 8], 'an unaffected matchup stays on screen');
});

test('a show taken off the list is dropped; a show added to it joins the game', () => {
  let st = fresh(ranks(SHOWS));
  st = { ...st, votes: [[20, 1], [1, 2]], removed: [20], pair: [20, 3] };
  const next = [...SHOWS.filter((s) => s.rank !== 20), { rank: 21, title: 'Show 21' }];
  const { game } = restore(serialize(st, SHOWS), next);
  assert.deepEqual(game.votes, [[1, 2]]);
  assert.deepEqual(game.removed, []);
  assert.ok(!game.order.includes(20));
  assert.ok(game.order.includes(21));
  assert.ok(game.pair && !game.pair.includes(20), 'a matchup naming a dropped show is re-dealt');
});

test('a version-1 save converts: votes kept, progress recomputed for the whole list', () => {
  const st = played(8);
  const v1 = JSON.stringify({ v: 1, titles: Object.fromEntries(SHOWS.map((s) => [s.rank, s.title])), game: { ...st, progress: 1 } });
  const { game, notice } = restore(v1, SHOWS);
  assert.equal(notice, null);
  assert.deepEqual(game.votes, st.votes);
  assert.deepEqual(game.removed, st.removed);
  assert.ok(game.progress < 1, `progress should be recomputed, got ${game.progress}`);
  assert.equal(JSON.parse(serialize(game, SHOWS)).v, SAVE_VERSION);
});
