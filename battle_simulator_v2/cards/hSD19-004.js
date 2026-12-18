/** 大空スバル (hSD19-004) 黄・Debut・HP100 */
export default {
  number: 'hSD19-004',
  collabEffect: {
    name: '大空スマイル',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      yield* ctx.searchDeckToStage({ match: { kind: 'holomen', level: 'Debut' }, count: 1, triggerEnter: true, title: 'デッキから公開してステージに出すDebutホロメンを選択' });
    },
  },
};
