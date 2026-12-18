/** 貯金箱籠城ASMR（イベント LIMITED / hBP10-096 / Q811） */
export default {
  number: 'hBP10-096',
  support: {
    canUse: (ctx) => ctx.nameIs(ctx.player.oshi, 'アユンダ・リス'),
    *run(ctx) {
      ctx.draw(4);
      ctx.player.forcePerformanceStep = true;
      ctx.scheduleDelayedTrigger({
        timing: 'nextSelfPerfStart',
        cardNumber: 'hBP10-096',
        abilityKey: 'discardTwo',
        label: '貯金箱籠城ASMR（手札2枚アーカイブ）',
      });
    },
  },
  delayedEffects: {
    *discardTwo(ctx) {
      if (ctx.player.hand.length === 0) return;
      const n = Math.min(2, ctx.player.hand.length);
      yield* ctx.payCost({ type: 'hand', min: n, max: n, ability: true });
    },
  },
  ai: { roleTags: ['draw'], playValue: 90, synergyWith: { names: ['アユンダ・リス'] } },
};
