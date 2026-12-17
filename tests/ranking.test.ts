import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  toMidRanks, withTiePos, computeLotteryPoints, LOTTERY_RATIO, lotteryProbs,
  applyGenderCorrection, computeAdjusted, computeCombined, computeBlocsScores, rankBlocsScores,
} from '../src/lib/ranking.ts';
import { resolveGroupDraw } from '../src/lib/lottery.ts';

const ranks = (...pairs: [string, number][]) => pairs.map(([username, rank]) => ({ username, rank }));

test('ties become mid-ranks', () => {
  const out = toMidRanks(ranks(['a', 1], ['b', 2], ['c', 2], ['d', 4]));
  assert.deepEqual(out.map(r => r.rank), [1, 2.5, 2.5, 4]);
});

test('tied scores share a position', () => {
  const out = withTiePos([{ s: 12 }, { s: 10 }, { s: 10 }, { s: 3 }], r => r.s);
  assert.deepEqual(out.map(r => r.pos), [1, 2, 2, 4]);
});

test('lottery points: each place is worth the ratio times the next', () => {
  const pts = computeLotteryPoints(ranks(['a', 1], ['b', 2], ['c', 3], ['d', 4]));
  assert.equal(pts[3], 1);
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(pts[i] / pts[i + 1] - LOTTERY_RATIO) < 1e-9);
});

test('tied people share the points of their places', () => {
  const plain = computeLotteryPoints(ranks(['a', 1], ['b', 2], ['c', 3], ['d', 4]));
  const tied = computeLotteryPoints(ranks(['a', 1], ['b', 2.5], ['c', 2.5], ['d', 4]));
  assert.equal(tied[1], tied[2]);
  assert.ok(Math.abs(tied[1] + tied[2] - plain[1] - plain[2]) < 1e-9);
});

test('the 1st share barely depends on the group size', () => {
  const share = (n: number) => {
    const pts = computeLotteryPoints(Array.from({ length: n }, (_, i) => ({ username: 'p' + i, rank: i + 1 })));
    return pts[0] / pts.reduce((s, p) => s + p, 0);
  };
  for (const n of [10, 20, 30]) assert.ok(Math.abs(share(n) - (1 - 1 / LOTTERY_RATIO)) < 0.02, `n=${n}`);
});

test('workshop bonus doubles one person only', () => {
  const base = lotteryProbs(ranks(['a', 1], ['b', 2], ['c', 3]), new Set());
  const bonus = lotteryProbs(ranks(['a', 1], ['b', 2], ['c', 3]), new Set(['c']));
  const share = (list: { username: string; prob: number }[], u: string) => list.find(p => p.username === u)!.prob;
  assert.ok(share(bonus, 'c') > share(base, 'c'));
  assert.ok(share(bonus, 'a') < share(base, 'a'));
});

test('gender correction needs both genders', () => {
  const r = ranks(['a', 1], ['b', 2], ['c', 3]);
  const out = applyGenderCorrection(r, { a: 'F', b: 'F', c: null });
  assert.deepEqual(out.map(x => x.trueRank), [1, 2, 3]);
});

test('probabilities add up to 100', () => {
  const r = ranks(['a', 1], ['b', 2], ['c', 2], ['d', 4], ['e', 5], ['f', 6]);
  const ctx = { genderMap: { a: 'M', b: 'F', c: 'M', d: 'F', e: 'M', f: 'F' }, atelierSet: new Set(['e']) };
  const total = computeAdjusted(r, ctx).reduce((s, p) => s + parseFloat(p.prob), 0);
  assert.ok(Math.abs(total - 100) < 0.01, `total ${total}`);
});

test('combined ranking keeps only people present in every event', () => {
  const ctx = { genderMap: {}, atelierSet: new Set<string>() };
  const out = computeCombined([ranks(['a', 1], ['b', 2], ['c', 3]), ranks(['a', 1], ['b', 2], ['d', 3])], null, ctx);
  assert.deepEqual(out.map(r => r.participant_username), ['a', 'b']);
  assert.deepEqual(out.map(r => r.position), [1, 2]);
});

test('combined ties share a position', () => {
  const ctx = { genderMap: {}, atelierSet: new Set<string>() };
  const out = computeCombined([ranks(['a', 1], ['b', 2], ['c', 3]), ranks(['b', 1], ['a', 2], ['c', 3])], null, ctx);
  assert.deepEqual(out.map(r => r.position), [1, 1, 3]);
});

test('bouldering points are split among toppers', () => {
  const scores = computeBlocsScores(
    [{ id: 1, points: 1000 }, { id: 2, points: 1000 }],
    [
      { participant_username: 'a', bloc_id: 1, topped: true },
      { participant_username: 'b', bloc_id: 1, topped: true },
      { participant_username: 'b', bloc_id: 2, topped: true },
      { participant_username: 'c', bloc_id: 2, topped: false },
    ],
  );
  assert.deepEqual(scores, { a: 500, b: 1500 });
});

test('equal bouldering scores share a position', () => {
  const out = rankBlocsScores({ a: 610, b: 1000, c: 610.0000001, d: 160 });
  assert.deepEqual(out.map(r => [r.username, r.pos]), [['b', 1], ['a', 2], ['c', 2], ['d', 4]]);
});

test('a person wins at most one category per draw', () => {
  const probs = [{ username: 'a', prob: 80 }, { username: 'b', prob: 10 }, { username: 'c', prob: 10 }];
  for (let i = 0; i < 200; i++) {
    const out = resolveGroupDraw([{ key: 'x', probs }, { key: 'y', probs }, { key: 'z', probs }]);
    const winners = Object.values(out);
    assert.equal(new Set(winners).size, 3);
  }
});
