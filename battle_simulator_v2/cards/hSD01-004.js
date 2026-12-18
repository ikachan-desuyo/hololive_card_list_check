/** ときのそら (hSD01-004) 白・Debut・HP50 */
export default {
  number: 'hSD01-004',
  collabEffect: {
    name: 'レッツダンス！',
    *run(ctx) {
      yield* ctx.addTurnBuff({ target: { zone: 'center' }, select: 'all', kind: 'artsPlus', amount: 20, description: 'このターン、センターホロメンのアーツ+20（レッツダンス！）' });
    },
  },
};
