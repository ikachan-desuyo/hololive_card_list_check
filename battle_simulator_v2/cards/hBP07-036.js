/**
 * 赤井はあと (hBP07-036) 赤・Debut・HP110
 * コラボエフェクト「AKAI HAATO VS HAACHAMA」: 後攻1T目ならデッキからDebut〈赤井はあと〉2枚をステージへ
 */
export default {
  number: 'hBP07-036',
  ai: { collabValue: () => 75 },
  collabEffect: {
    name: 'AKAI HAATO VS HAACHAMA',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      yield* ctx.searchDeckToStage({
        match: { kind: 'holomen', level: 'Debut', name: '赤井はあと' },
        count: 2,
        title: 'ステージに出すDebut〈赤井はあと〉を選択（2枚）',
      });
    },
  },
};
