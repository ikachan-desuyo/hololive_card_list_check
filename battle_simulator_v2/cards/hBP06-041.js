/** ハコス・ベールズ (hBP06-041) 赤・Debut */
export default {
  number: 'hBP06-041',
  ai: { roleTags: ['draw'] },
  collabEffect: {
    name: 'GYM RAT',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      ctx.draw(3);
      yield* ctx.payCost({ type: 'hand', count: Math.min(2, ctx.player.hand.length), title: 'アーカイブする手札を選択' });
    },
  },
};
