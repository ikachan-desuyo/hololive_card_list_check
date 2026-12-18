/** さくらみこ (hBP03-030) 赤・2nd */
const count35P = (ctx, holomem) => (holomem?.attachments || []).filter((c) => ctx.nameIs(c, '35P')).length;

export default {
  number: 'hBP03-030',
  ai: { synergyWith: { names: ['35P'] } },
  activatedAbilities: [{
    name: 'エリートギャンブル',
    oncePerTurn: true,
    canUse(ctx) {
      return ctx.inSourceZone('center') && count35P(ctx, ctx.sourceHolomem) > 0;
    },
    *run(ctx) {
      yield* ctx.rollDiceFlow({
        branches: [{
          test: (v) => v === 3 || v === 5,
          *run(c) {
            yield* c.buffHolomems({
              select: 'self',
              kind: 'artsPlus',
              amount: 50,
              description: `このターン、${c.sourceHolomem.stack[0].name} のアーツ+50（エリートギャンブル）`,
            });
          },
        }],
      });
    },
  }],
  arts: {
    'エリート巫女': {
      dmgBonus(ctx) {
        return count35P(ctx, ctx.sourceHolomem) * 20;
      },
    },
  },
};
