/** 宝鐘マリン (hBP02-031) 赤・1st */
export default {
  number: 'hBP02-031',
  bloomEffect: {
    name: 'キミたちの声が船長の支えです！',
    *run(ctx) {
      yield* ctx.dealSpecialDamageTo({ target: { zone: 'collab' }, select: 'unique', amount: 20 });
    },
  },
};
