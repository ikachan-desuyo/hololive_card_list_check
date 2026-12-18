/** 森カリオペ (hSD18-009) 紫・2nd・HP160 */
export default {
  number: 'hSD18-009',
  collabEffect: {
    name: 'ペイルライダー',
    *run(ctx) {
      if (ctx.countCards('archive', { kind: 'holomen' }) < 6) return;
      yield* ctx.dealSpecialDamageTo({ target: { zone: 'center' }, select: 'unique', amount: 20 });
    },
  },
};
