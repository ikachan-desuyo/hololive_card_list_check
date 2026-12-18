/** ラオーラ・パンテーラ (hBP04-016) 白・Debut */
export default {
  number: 'hBP04-016',
  ai: { roleTags: ['search'], synergyWith: { tags: ['Justice'] } },
  arts: {
    'チアオーラ': {
      *run(ctx) {
        if (ctx.engine._stageCount(ctx.player) > 5) return;
        yield* ctx.searchDeckToStage({
          match: { kind: 'holomen', level: 'Spot', tag: 'Justice' },
          count: 1,
          title: 'ステージに出す #Justice のSpotホロメンを選択（任意）',
        });
      },
    },
  },
};
