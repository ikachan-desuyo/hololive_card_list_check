/** チキン温め会場（イベント LIMITED / hBP10-095 / Q807-810） */
export default {
  number: 'hBP10-095',
  support: {
    canUse(ctx) {
      return (ctx.player.downedCardsLastOppTurn || []).length > 0 && !!ctx.player.center;
    },
    *run(ctx) {
      const target = ctx.player.center;
      if (!target) return;
      ctx.scheduleDelayedTrigger({
        timing: 'nextOppPerfStart',
        cardNumber: 'hBP10-095',
        abilityKey: 'restCenter',
        targetUid: target.uid,
        label: 'チキン温め会場（センター後退）',
      });
    },
  },
  delayedEffects: {
    restCenter(ctx) {
      if (!ctx.player.collab || !ctx.sourceHolomem) return;
      ctx.moveToBackRestedSkipReset(ctx.sourceHolomem);
    },
  },
  ai: { roleTags: ['wall', 'disrupt'], playValue: 65 },
};
