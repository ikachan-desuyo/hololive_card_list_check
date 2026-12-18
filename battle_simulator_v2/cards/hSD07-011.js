/** さくらみこ (hSD07-011) 赤・Debut・HP60 */
export default {
  number: 'hSD07-011',
  collabEffect: {
    name: 'バーニン♪ バーニン♪',
    *run(ctx) {
      yield* ctx.dealSpecialDamageTo({ target: { zone: 'center' }, select: 'unique', amount: 10 });
    },
  },
};
