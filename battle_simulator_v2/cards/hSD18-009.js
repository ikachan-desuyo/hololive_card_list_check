/** 森カリオペ (hSD18-009) 紫・2nd・HP160 */
export default {
  number: 'hSD18-009',
  ai: { collabValue: ({ player, opp }) => (opp.center && player.archive.filter((c) => c.kind === 'holomen').length >= 6 ? 24 : 0) },
  collabEffect: {
    name: 'ペイルライダー',
    *run(ctx) {
      if (ctx.countCards('archive', { kind: 'holomen' }) < 6) return;
      yield* ctx.dealSpecialDamageTo({ target: { zone: 'center' }, select: 'unique', amount: 20 });
    },
  },
};
