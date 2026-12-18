/** さくらみこ (hSD16-004) 赤・Debut・HP80 */
export default {
  number: 'hSD16-004',
  collabEffect: {
    name: '後攻なんですｹｰﾄﾞ',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      yield* ctx.searchDeckToAttach({ match: { name: '35P' }, target: { self: true }, count: 1, title: 'デッキから公開して付ける〈35P〉を選択' });
    },
  },
};
