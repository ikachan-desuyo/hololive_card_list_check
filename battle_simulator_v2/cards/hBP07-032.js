/**
 * 輪堂千速 (hBP07-032) 緑・Debut・HP130
 * コラボエフェクト「ドライブ行こうよ」: 後攻1T目ならデッキから1st〈輪堂千速〉と〈ふぐ太郎〉1枚ずつサーチ
 */
export default {
  number: 'hBP07-032',
  ai: { collabValue: () => 75 },
  collabEffect: {
    name: 'ドライブ行こうよ',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      yield* ctx.searchDeckToHandEach({
        specs: [
          { match: { kind: 'holomen', level: '1st', name: '輪堂千速' }, title: 'デッキから1stホロメンの〈輪堂千速〉1枚を公開して手札に加える' },
          { match: { kind: 'support', name: 'ふぐ太郎' }, title: 'デッキから〈ふぐ太郎〉1枚を公開して手札に加える' },
        ],
      });
    },
  },
};
