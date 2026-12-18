/** 白上フブキ (hSD14-004) 白・Debut・HP90 */
export default {
  number: 'hSD14-004',
  collabEffect: {
    name: '白上のとこにおいでー',
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      yield* ctx.searchDeckToHand({ match: { supportType: 'マスコット' }, count: 1, title: '手札に加えるマスコットを選択' });
    },
  },
};
