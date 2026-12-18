/** 白上フブキ (hSD02-010) 無色・Spot・HP80 */
export default {
  number: 'hSD02-010',
  collabEffect: {
    name: '帰ってきなさーい',
    *run(ctx) {
      yield* ctx.recoverArchiveToHand({ match: { supportType: 'マスコット' }, count: 1, optional: true, title: '手札に戻すマスコットを選択' });
    },
  },
};
