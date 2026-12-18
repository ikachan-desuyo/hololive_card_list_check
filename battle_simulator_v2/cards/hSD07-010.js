/** 白銀ノエル (hSD07-010) 白・Debut・HP70 */
export default {
  number: 'hSD07-010',
  collabEffect: {
    name: '大物の確証',
    *run(ctx) {
      yield* ctx.addTurnBuff({ target: { zone: 'center' }, select: 'all', kind: 'artsPlus', amount: 10, description: 'このターン、自分のセンターホロメンのアーツ+10' });
    },
  },
};
