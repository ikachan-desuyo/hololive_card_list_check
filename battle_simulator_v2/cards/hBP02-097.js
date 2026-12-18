/** UDIN (hBP02-097) サポート・マスコット */
export default {
  number: 'hBP02-097',
  ai: { roleTags: ['draw'], synergyWith: { names: ['クレイジー・オリー'] } },
  attached: { artsPlus() { return 10; } },
  triggers: {
    *onBloom(ctx) {
      if (!ctx.sourceHolomem?.stack?.[0] || !ctx.nameIs(ctx.sourceHolomem.stack[0], 'クレイジー・オリー')) return;
      ctx.draw(1);
      if (ctx.player.hand.length > 0) {
        yield* ctx.payCost({ type: 'hand', count: 1, title: 'アーカイブする手札1枚を選択' });
      }
    },
  },
};
