/** 一条莉々華 1st（hBP10-061） */
function lifeLost(ctx) {
  const init = ctx.player.initialLife ?? ctx.player.oshi?.life ?? 5;
  return Math.max(0, init - ctx.player.life.length);
}

export default {
  number: 'hBP10-061',
  arts: {
    '弱音はここに置いていく': {
      *run(ctx) {
        ctx.draw(1);
        if (ctx.player.hand.length > 0) {
          yield* ctx.payCost({ type: 'hand', count: 1, ability: true });
        }
      },
    },
    'リスクをバネに': {
      dmgBonus: (ctx) => 10 * lifeLost(ctx),
    },
  },
  ai: { roleTags: ['draw', 'finisher'], synergyWith: { names: ['一条莉々華'], tags: ['ReGLOSS'] } },
};
