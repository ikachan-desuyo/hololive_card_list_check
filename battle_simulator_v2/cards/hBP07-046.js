/**
 * エリザベス・ローズ・ブラッドフレイム (hBP07-046) 赤・Debut・HP130
 * コラボエフェクト「後の先を取る！」: 後攻1T目ならデッキから1st〈エリザベス〉と〈Thorn〉1枚ずつサーチ
 */
export default {
  number: 'hBP07-046',
  ai: { collabValue: () => 75 },
  collabEffect: {
    name: '後の先を取る！',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      yield* ctx.searchDeckToHandEach({
        specs: [
          {
            match: { kind: 'holomen', level: '1st', name: 'エリザベス・ローズ・ブラッドフレイム' },
            title: 'デッキから1stホロメンの〈エリザベス・ローズ・ブラッドフレイム〉1枚を公開して手札に加える',
          },
          {
            match: { kind: 'support', name: 'Thorn' },
            title: 'デッキから〈Thorn〉1枚を公開して手札に加える',
          },
        ],
      });
    },
  },
};
