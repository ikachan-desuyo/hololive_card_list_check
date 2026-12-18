/** アユンダ・リス Buzz 1st（hBP10-023） */
function countGBYCheers(ctx, holomem) {
  let total = 0;
  const mult = ctx.engine.effects?.cheerCountMultiplier
    ? (c) => ctx.engine.effects.cheerCountMultiplier(holomem, ctx.playerIdx, c) || 1
    : () => 1;
  for (const ch of holomem?.cheers || []) {
    const eff = ctx.cheerEffectiveColors(holomem, ch);
    if (eff.has('緑') || eff.has('青') || eff.has('黄')) total += mult(ch);
  }
  return total;
}

export default {
  number: 'hBP10-023',
  arts: {
    'United AREA 15': {
      dmgBonus: (ctx) => (countGBYCheers(ctx, ctx.sourceHolomem) >= 10 ? 200 : 0),
      *run(ctx) {
        if (ctx.player.cheerDeck.length === 0) return;
        const entry = yield ctx.chooseHolomem({
          side: 'self',
          filter: { tag: 'ID1期生', buzz: true },
          title: 'エールを送る#ID1期生Buzzホロメンを選択',
        });
        if (entry) ctx.sendCheersFromCheerDeckTop(entry.holomem, { count: 1 });
      },
    },
  },
  ai: { roleTags: ['ramp', 'finisher'], synergyWith: { names: ['アユンダ・リス'], tags: ['ID1期生'] } },
};
