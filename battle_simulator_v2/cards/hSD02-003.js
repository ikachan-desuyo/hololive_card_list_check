/** 百鬼あやめ (hSD02-003) 赤・Debut・HP70 */
export default {
  number: 'hSD02-003',
  collabEffect: {
    name: '業',
    *run(ctx) {
      yield* ctx.dealSpecialDamageTo({ target: { zone: 'collab' }, select: 'unique', amount: 10 });
    },
  },
};
