/**
 * 輪堂千速 (hBP07-033) 緑・1st・HP160
 * ブルームエフェクト「ティールマーメイド」: 今ターンBloomした自#FLOW#GLOW 1人アーツ+30
 */
export default {
  number: 'hBP07-033',
  ai: { bloomValue: 45 },
  bloomEffect: {
    name: 'ティールマーメイド',
    *run(ctx) {
      yield* ctx.buffHolomems({
        target: { bloomedThisTurn: true, allTags: ['FLOW', 'GLOW'] },
        select: 'choose',
        kind: 'artsPlus',
        amount: 30,
        title: 'このターン アーツ+30する、このターンにBloomした #FLOW #GLOW ホロメンを選択',
      });
    },
  },
};
