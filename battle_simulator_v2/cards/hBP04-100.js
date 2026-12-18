/** ココロ (hBP04-100) サポート・マスコット */
export default {
  number: 'hBP04-100',
  ai: { roleTags: ['wall', 'finisher'], synergyWith: { names: ['博衣こより'] } },
  attached: { hpPlus: () => 20 },
  triggers: {
    *onCollab(ctx) {
      const host = ctx.sourceHolomem;
      if (!host || !ctx.nameIs(host.stack[0], '博衣こより')) return;
      yield* ctx.addTurnBuff({ target: { only: host }, select: 'all', kind: 'artsPlus', amount: 10, description: 'ココロ: このターン アーツ+10' });
    },
  },
};
