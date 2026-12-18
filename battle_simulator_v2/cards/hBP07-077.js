/**
 * 桃鈴ねね (hBP07-077) 黄・Debut・HP130
 * コラボエフェクト「あぱぱ」: 後攻1T目ならデッキから#5期生 2ndホロメン1枚サーチ
 */
export default {
  number: 'hBP07-077',
  ai: { collabValue: () => 65 },
  collabEffect: {
    name: 'あぱぱ',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', level: '2nd', tag: '5期生' },
        title: '手札に加える #5期生 を持つ 2nd ホロメンを選択',
      });
    },
  },
};
