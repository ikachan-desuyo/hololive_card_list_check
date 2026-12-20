/** アユンダ・リス (hBP03-077) 黄・1st */
export default {
  number: 'hBP03-077',
  ai: { roleTags: ['search'], synergyWith: { tags: ['ID1期生'] }, bloomValue: ({ engine, player }) => (engine._stageCount(player) <= 5 && player.deck.length > 0 ? 38 : 0), },
  bloomEffect: {
    name: '同期の絆',
    *run(ctx) {
      if (ctx.engine._stageCount(ctx.player) > 5) return;
      yield* ctx.searchDeckToStage({
        match: { kind: 'holomen', level: 'Debut', tag: 'ID1期生' },
        count: 1,
        triggerEnter: true,
        title: 'ステージに出す #ID1期生 Debutホロメンを選択（任意）',
      });
    },
  },
};
