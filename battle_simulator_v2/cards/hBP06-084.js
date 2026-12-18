/** AIこより (hBP06-084) 無色・Spot */
export default {
  number: 'hBP06-084',
  ai: { roleTags: ['finisher'], synergyWith: { names: ['博衣こより'] } },
  triggers: {
    *onBatonMove(ctx) {
      yield* ctx.addTurnBuff({
        target: { name: '博衣こより' },
        select: 'choose',
        kind: 'artsPlus',
        amount: 20,
        title: 'このターン アーツ+20する〈博衣こより〉を選択',
      });
    },
  },
};
