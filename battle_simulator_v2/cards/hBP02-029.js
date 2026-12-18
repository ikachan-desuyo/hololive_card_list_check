/** 宝鐘マリン (hBP02-029) 赤・Debut */
export default {
  number: 'hBP02-029',
  collabEffect: {
    name: 'マリンと宅飲み',
    *run(ctx) {
      yield* ctx.dealSpecialDamageTo({ target: { zone: 'collab' }, select: 'unique', amount: 20 });
    },
  },
};
