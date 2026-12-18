/** 桃鈴ねね (hBP04-083) 黄・Debut */
export default {
  number: 'hBP04-083',
  ai: { roleTags: ['search'], synergyWith: { tags: ['5期生'] } },
  arts: {
    'こんねね～': {
      *run(ctx) {
        if (ctx.engine._stageCount(ctx.player) > 5) return;
        yield* ctx.searchDeckToStage({
          match: { kind: 'holomen', level: 'Debut', tag: '5期生' },
          count: 1,
          title: 'ステージに出す #5期生 のDebutホロメンを選択（任意）',
        });
      },
    },
  },
};
