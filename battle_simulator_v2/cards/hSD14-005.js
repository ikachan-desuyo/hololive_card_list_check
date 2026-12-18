/** 白上フブキ (hSD14-005) 白・Debut・HP100 */
export default {
  number: 'hSD14-005',
  collabEffect: {
    name: 'いっちにー、さんしー',
    *run(ctx) {
      yield* ctx.addTurnBuff({ target: { zone: 'center' }, select: 'all', kind: 'artsPlus', amount: 10, description: 'このターン、自分のセンターホロメンのアーツ+10' });
    },
  },
};
