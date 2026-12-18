/** 愛情いっぱい召し上がれ♪ (hBP06-086) サポート・イベント・LIMITED */
export default {
  number: 'hBP06-086',
  ai: { roleTags: ['draw', 'wall'] },
  support: {
    canUse: (ctx) => ctx.player.deck.length > 0 || ctx.findHolomems('self', { damaged: true }).length > 0,
    *run(ctx) {
      ctx.draw(1);
      yield* ctx.healHolomems({ amount: 100, count: 1, title: 'HP100回復するホロメンを選択' });
    },
  },
};
