/** みっころね24 (hBP02-084) サポート・イベント・LIMITED */
export default {
  number: 'hBP02-084',
  ai: {
    roleTags: ['draw', 'search'],
    keepValue: 70,
    discardCost: -45,
    supportValue({ player }) {
      if (player.deck.length === 0) return 0;
      return player.deck.length >= 2 ? 30 : 12;
    },
  },
  support: {
    canUse(ctx) { return ctx.player.deck.length > 0; },
    *run(ctx) {
      ctx.draw(2);
      yield* ctx.rollDiceFlow({
        branches: [
          {
            test: (v) => [3, 5, 6].includes(v),
            *run(c) {
              yield* c.searchDeckToHand({
                match: { kind: 'holomen', level: 'Debut' },
                title: 'デッキから手札に加えるDebutホロメンを選択',
              });
            },
          },
          { test: (v) => [2, 4].includes(v), run: (c) => c.draw(1) },
        ],
      });
    },
  },
};
