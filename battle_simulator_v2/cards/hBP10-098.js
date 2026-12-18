/** Ririka's Kitchen（イベント LIMITED / hBP10-098） */
function lifeLost(ctx) {
  const init = ctx.player.initialLife ?? ctx.player.oshi?.life ?? 5;
  return Math.max(0, init - ctx.player.life.length);
}

export default {
  number: 'hBP10-098',
  support: {
    canUse: (ctx) => ctx.nameIs(ctx.player.oshi, '一条莉々華')
      && lifeLost(ctx) >= 7
      && (ctx.opponent.holoPower.length > 0 || ctx.player.deck.length > 0),
    *run(ctx) {
      yield* ctx.archiveHoloPowerTop(2, { side: 'opp' });
      ctx.millToHoloPower(2);
    },
  },
  ai: { roleTags: ['disrupt', 'ramp'], playValue: 85, synergyWith: { names: ['一条莉々華'] } },
};
