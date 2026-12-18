/**
 * 轟はじめ (hBP09-016) ホロメン・白・Debut (HP: 110)
 * コラボエフェクト「はじめの負けん気」:
 *   自分が後攻で最初のターンなら、自分のデッキから、バトンタッチに必要な無色が1つの
 *   〈轟はじめ〉2枚を公開し、手札に加える。そしてデッキをシャッフルする。
 */
export default {
  number: 'hBP09-016',

  collabEffect: {
    name: 'はじめの負けん気',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', name: '轟はじめ', batonColorlessCount: { eq: 1 } },
        count: 2,
        reveal: true,
        shuffle: true,
        title: '手札に加えるバトン必要無色1つの〈轟はじめ〉を選択',
      });
    },
  },

  ai: {
    roleTags: ['search'],
    synergyWith: { names: ['轟はじめ'], tags: ['ReGLOSS'] },
  },
};
