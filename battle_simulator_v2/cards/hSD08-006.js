/** 常闇トワ (hSD08-006) 紫・Debut・HP90 */
export default {
  number: 'hSD08-006',
  collabEffect: {
    name: '花火見ていく？',
    *run(ctx) {
      yield* ctx.dealSpecialDamageTo({ target: { zone: 'center' }, select: 'unique', amount: ctx.isFirstTurnGoingSecond() ? 20 : 10 });
    },
  },
};
