// 题库入口：两个专题，题号（芝士架构 case id）全局唯一。
import { CASES as EMB } from './data/embedded.js';
import { CASES as WDB } from './data/webdb.js';

export const TRACKS = [
  {
    key: 'emb', name: '嵌入式', cases: EMB,
    blurb: '前 4 道是嵌入式本体，后 2 道是安全关键设备和物联网方向的延伸。',
    sample: ['问题 1 从哪几个角度答？', '先找题干锚点：<b>“规定的时间内”</b>说的是实时性，<b>“有限的计算能力”</b>说的是资源约束……'],
  },
  {
    key: 'wdb', name: 'Web 与数据库', cases: WDB,
    blurb: '缓存和 Redis 几乎每场都考，先刷它们；最后一道大数据架构是延伸。',
    sample: ['问题 2 从哪几个角度答？', '先找题干锚点：<b>“必须人工将某个从节点提升为主节点”</b>，说明主从复制缺的是<b>自动故障转移</b>……'],
  },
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
