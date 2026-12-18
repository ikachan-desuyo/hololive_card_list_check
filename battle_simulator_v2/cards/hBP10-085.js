/** バトルパソコン（アイテム / hBP10-085） */
export default {
  number: 'hBP10-085',
  support: {
    canUse: (ctx) => ctx.player.deck.length > 0,
    *run(ctx) {
      const v = yield* ctx.rollDice();
      if (v === 1) {
        yield* ctx.searchDeckToHand({
          match: { kind: 'holomen', level: '1st' },
          count: 1,
        });
      } else {
        yield* ctx.searchDeckToHand({
          match: { kind: 'holomen', level: 'Debut', hasExtra: true },
          count: 1,
        });
      }
    },
  },
  ai: { roleTags: ['search'], playValue: 70 },
};
