/** ふつうのパソコン (hBP01-104) サポート・アイテム */
export default {
  number: 'hBP01-104',
  ai: {
    developSupport: true,
    keepValue: ({ engine, player }) => (engine._stageCount(player) < 4 ? 65 : 30),
    discardCost: ({ engine, player }) => (engine._stageCount(player) < 4 ? -40 : 0),
    roleTags: ['search'],
    supportValue({ engine, player }) {
      return engine._stageCount(player) < 4 ? 32 : 6;
    },
  },
  support: {
    canUse(ctx) { return ctx.engine._stageCount(ctx.player) < 6 && ctx.player.deck.length > 0; },
    *run(ctx) {
      yield* ctx.searchDeckToStage({
        match: { kind: 'holomen', level: 'Debut' },
        count: 1,
        triggerEnter: true,
        title: 'ステージに出すDebutホロメンを選択',
      });
    },
  },
};
