/** 森カリオペ (hSD18-004) 紫・Debut・HP90 */
export default {
  number: 'hSD18-004',
  collabEffect: {
    name: 'みーなさんっ',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      yield* ctx.revealTopDeckAndProcess({ count: 1, useRevealBonus: false, dest: 'archive' });
      ctx.draw(1);
    },
  },
};
