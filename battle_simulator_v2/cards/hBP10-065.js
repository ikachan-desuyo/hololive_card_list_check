/** 一条莉々華 2nd（hBP10-065） */
function lifeLost(ctx) {
  const init = ctx.player.initialLife ?? ctx.player.oshi?.life ?? 5;
  return Math.max(0, init - ctx.player.life.length);
}

export default {
  number: 'hBP10-065',
  bloomEffect: {
    name: '酔っぱらいわかめ',
    zone: ['center'],
    *run(ctx) {
      if (!ctx.inSourceZone('center') || lifeLost(ctx) < 4) return;
      const ret = yield* ctx.returnCheerToCheerDeckBottom({
        from: 'stage',
        side: 'opp',
        target: { zone: 'center' },
        count: 1,
      });
      if (ret.length > 0 && ctx.player.cheerDeck.length > 0 && ctx.sourceHolomem) {
        ctx.sendCheersFromCheerDeckTop(ctx.sourceHolomem, { count: 1 });
      }
    },
  },
  arts: {
    'ろんとうにすみせまんでした。': {
      dmgBonus(ctx) {
        const lost = lifeLost(ctx);
        return lost >= 6 ? 100 : (lost >= 4 ? 60 : 0);
      },
    },
  },
  ai: { roleTags: ['disrupt', 'ramp', 'finisher'], synergyWith: { names: ['一条莉々華'], tags: ['ReGLOSS'] }, bloomValue: ({ player, holomem, opp }) => (player.center === holomem && Math.max(0, (player.initialLife ?? player.oshi?.life ?? 5) - player.life.length) >= 4 && opp.center && (opp.center.cheers || []).length > 0 ? 36 : 0), },
};
