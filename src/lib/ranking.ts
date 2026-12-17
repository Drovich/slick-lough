// Ranking & lottery math shared by the results and admin pages.
// All ranks are 1-indexed; ties are handled through mid-ranks.

export type RawRanking = { username: string; rank: number };

export type RankingCtx = {
  genderMap: Record<string, string | null>; // username → 'F' | 'M' | null
  atelierSet: Set<string>;                  // usernames with the workshop ×2 bonus
  ratio?: number;                           // lottery ratio, default DEFAULT_LOTTERY.ratio
};

export function median(arr: number[]): number {
  if (!arr.length) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function mean(arr: number[]): number {
  return arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : 0;
}

// Tie-aware positions: ranks [10, 10, 12] → pos 1, 1, 3
export function withTiePos<T>(sorted: T[], keyFn: (item: T) => unknown): (T & { pos: number })[] {
  let pos = 1;
  return sorted.map((item, i, arr) => {
    if (!(i > 0 && keyFn(item) === keyFn(arr[i - 1]))) pos = i + 1;
    return { ...item, pos };
  });
}

// Ties → mid-ranks: two tied at pos 2 → both rank 2.5
export function toMidRanks(items: RawRanking[]): RawRanking[] {
  if (!items.length) return [];
  const sorted = [...items].sort((a, b) => a.rank - b.rank);
  const out: RawRanking[] = [];
  let i = 0;
  while (i < sorted.length) {
    let j = i + 1;
    while (j < sorted.length && sorted[j].rank === sorted[i].rank) j++;
    const mid = (i + 1 + j) / 2; // average of 1-indexed positions i+1..j
    for (let k = i; k < j; k++) out.push({ ...sorted[k], rank: mid });
    i = j;
  }
  return out;
}

// Lottery weight: ratio ** -rank, so each place is worth the ratio times the
// next one and the 1st gets about 1 − 1/ratio (20% at 1.25) whatever the group
// size. Ranks may be fractional, or below 1 after the gender bonus: same formula.
// combinedByValue: combined prizes are drawn from the average corrected rank
// itself (gaps count) rather than from the place in the combined ranking.
// Editable in /admin, stored as JSON under the competition_config key 'lottery'.
export type LotterySettings = { ratio: number; combinedByValue: boolean };
export const DEFAULT_LOTTERY: LotterySettings = { ratio: 1.25, combinedByValue: true };

export function parseLotterySettings(value?: string | null): LotterySettings {
  let v: any = {};
  try { v = JSON.parse(value || '{}') ?? {}; } catch {}
  return {
    ratio: typeof v.ratio === 'number' && v.ratio >= 1 && v.ratio <= 3 ? v.ratio : DEFAULT_LOTTERY.ratio,
    combinedByValue: typeof v.combinedByValue === 'boolean' ? v.combinedByValue : DEFAULT_LOTTERY.combinedByValue,
  };
}

type CombinedRow = { participant_username: string; position: number; rank_value: number };

// Combined ranking rows → ranks fed to the lottery
export function combinedLotteryRanks(rows: CombinedRow[], byValue = DEFAULT_LOTTERY.combinedByValue): RawRanking[] {
  return byValue
    ? rows.map(r => ({ username: r.participant_username, rank: Number(r.rank_value) })).sort((a, b) => a.rank - b.rank)
    : toMidRanks(rows.map(r => ({ username: r.participant_username, rank: r.position })));
}

// Ranked list → lottery probability (%) per person, with the workshop ×2 bonus
export function lotteryProbs(ranked: RawRanking[], atelierSet: Set<string>, ratio = DEFAULT_LOTTERY.ratio) {
  const pts = ranked.map(r => ratio ** -r.rank * (atelierSet.has(r.username) ? 2 : 1));
  const total = pts.reduce((s, p) => s + p, 0);
  return ranked.map((r, i) => ({ username: r.username, rank: r.rank, prob: pts[i] / total * 100 }));
}

// Gender correction ("la magie"):
// Δ = avg(median diff, mean diff) in percentile space (F − M)
// Δ > 0 → F disadvantaged ; Δ < 0 → M disadvantaged
// boost = |Δ| × min(2·n, N) where n = size of the disadvantaged subgroup
// adjustedRank_disadvantaged = rank − boost, i.e. lottery weight × ratio^boost
export function applyGenderCorrection(
  rankings: RawRanking[],
  genderMap: RankingCtx['genderMap'],
): { username: string; trueRank: number }[] {
  const identity = () => rankings.map(r => ({ username: r.username, trueRank: r.rank }));
  if (rankings.length < 2) return identity();
  const total = rankings.length;
  const withG = rankings.map(r => ({ ...r, gender: genderMap[r.username] || null, pct: r.rank / total }));
  const fPcts = withG.filter(r => r.gender === 'F').map(r => r.pct);
  const mPcts = withG.filter(r => r.gender === 'M').map(r => r.pct);
  if (!fPcts.length || !mPcts.length) return identity();
  const delta = ((median(fPcts) - median(mPcts)) + (mean(fPcts) - mean(mPcts))) / 2;
  const disadvantaged = delta >= 0 ? 'F' : 'M';
  const n = delta >= 0 ? fPcts.length : mPcts.length;
  const boost = Math.abs(delta) * Math.min(2 * n, total);
  return withG.map(r => ({
    username: r.username,
    trueRank: r.gender === disadvantaged ? r.rank - boost : r.rank,
  }));
}

// Mid-ranks → gender correction → lottery probs, best first.
// rawAdj is the corrected rank, used as is (not re-sorted into places).
export function computeAdjusted(
  rawRankings: RawRanking[],
  { genderMap, atelierSet, ratio }: RankingCtx,
  applyGender = true,
) {
  if (!rawRankings.length) return [];
  const midRanked = toMidRanks(rawRankings);
  const corrected = applyGender
    ? applyGenderCorrection(midRanked, genderMap)
    : midRanked.map(r => ({ username: r.username, trueRank: r.rank }));
  const sorted = corrected.map(r => ({ username: r.username, rank: r.trueRank })).sort((a, b) => a.rank - b.rank);
  return lotteryProbs(sorted, atelierSet, ratio).map(p => ({
    username: p.username,
    rawAdj: p.rank,
    prob: p.prob.toFixed(3),
  }));
}

// Combined ranking across events, restricted to participants present in all of them.
// normalized_rank = adjustedRank × N_combined / N_event, averaged across events.
export function computeCombined(
  eventRankings: RawRanking[][],
  applyGenderArr: boolean[] | null,
  ctx: RankingCtx,
) {
  const sets = eventRankings.map(e => new Set(e.map(r => r.username)));
  const common = [...sets[0]].filter(u => sets.every(s => s.has(u)));
  if (common.length < 2) return [];
  const nCombined = common.length;

  const normalizedPerEvent = eventRankings.map((eventRanks, idx) => {
    const nEvent = eventRanks.length;
    const applyGender = applyGenderArr ? applyGenderArr[idx] !== false : true;
    const adjusted = computeAdjusted(eventRanks, ctx, applyGender);
    const adjustedMap = Object.fromEntries(adjusted.map(r => [r.username, r.rawAdj]));
    return common.map(username => ({
      username,
      norm: (adjustedMap[username] ?? nEvent) * (nCombined / nEvent),
    }));
  });

  const totals: Record<string, number> = {};
  normalizedPerEvent.forEach(ev => ev.forEach(r => { totals[r.username] = (totals[r.username] || 0) + r.norm; }));
  const nEvents = eventRankings.length;
  const sorted = Object.entries(totals)
    .map(([username, sum]) => ({ participant_username: username, rank_value: Math.round(sum / nEvents * 100) / 100 }))
    .sort((a, b) => a.rank_value - b.rank_value);
  return withTiePos(sorted, r => r.rank_value).map(({ pos, ...r }) => ({ ...r, position: pos }));
}

// Bouldering scores: each problem's points are split among its toppers
export function computeBlocsScores(
  blocsList: { id: number; points: number }[],
  results: { participant_username: string; bloc_id: number; topped: boolean }[],
): Record<string, number> {
  const scores: Record<string, number> = {};
  blocsList.forEach(bloc => {
    const toppers = results.filter(r => r.bloc_id === bloc.id && r.topped);
    if (!toppers.length) return;
    const share = bloc.points / toppers.length;
    toppers.forEach(r => { scores[r.participant_username] = (scores[r.participant_username] ?? 0) + share; });
  });
  return scores;
}

// Bouldering scores rounded and sorted best first; equal scores share a position
export function rankBlocsScores(scores: Record<string, number>) {
  const sorted = Object.entries(scores)
    .map(([username, score]) => ({ username, score: Math.round(score) }))
    .sort((a, b) => b.score - a.score);
  return withTiePos(sorted, r => r.score);
}
