/** 白上フブキ (hSD14-007) 白・1st・HP130 */
export default {
  number: 'hSD14-007',
  bloomEffect: {
    name: 'Message for You -フブキ-',
    *run(ctx) {
      yield* ctx.addTurnBuff({ target: { zone: 'center' }, select: 'all', kind: 'artsPlus', amount: 10, description: 'このターンの間、自分のセンターホロメンのアーツ+10' });
    },
  },
};
