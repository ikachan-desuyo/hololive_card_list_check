/**
 * IRyS (hBP08-008) 白・Debut・HP130
 * コラボエフェクト「Promise of Spring」: 後攻1T目なら自#Promise 1人アーツ+30、紫エール在なら1ドロー
 */
export default {
  number: 'hBP08-008',
  ai: { collabValue: () => 60 },
  collabEffect: {
    name: 'Promise of Spring',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      yield* ctx.buffHolomems({
        target: { tag: 'Promise' }, select: 'choose', kind: 'artsPlus', amount: 30,
        title: 'このターンの間アーツ+30する#Promiseホロメンを選択',
      });
      if (ctx.ownStageCheerColors().includes('紫')) ctx.draw(1);
    },
  },
};
