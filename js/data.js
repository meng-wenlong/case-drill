// 题库入口：各专题的题号（芝士架构 case id）全局唯一。
import { CASES as REQ } from './data/required.js';
import { CASES as EMB } from './data/embedded.js';
import { CASES as WDB } from './data/webdb.js';

export const TRACKS = [
  { key: 'req', name: '必选题', cases: REQ },
  { key: 'emb', name: '嵌入式', cases: EMB },
  { key: 'wdb', name: 'Web 与数据库', cases: WDB },
];
for (const T of TRACKS) for (const C of T.cases) C.track = T.key;

export const trackOf = Object.fromEntries(TRACKS.map((T) => [T.key, T]));
export const CASES = TRACKS.flatMap((T) => T.cases);
export const byId = Object.fromEntries(CASES.map((c) => [String(c.id), c]));

// 每个子问题中填空部分与文字部分的分值
export function split(sq) {
  const fillN = sq.fill ? sq.fill.blanks.length : 0;
  const ptsSum = sq.pts ? sq.pts.reduce((s, x) => s + x.p, 0) : 0;
  let fillPts = 0;
  if (sq.fill) {
    const explicit = sq.fill.blanks.every((b) => b.p);
    fillPts = explicit ? sq.fill.blanks.reduce((s, b) => s + b.p, 0) : sq.fill.w ?? (sq.score - ptsSum);
  }
  return { fillN, fillPts, ptsSum, per: (b) => (b.p ?? fillPts / fillN) };
}
