/** ジジ・ムリン (hSD13-009) 黄・Debut・HP120 */
export default {
  number: 'hSD13-009',
  collabEffect: {
    name: 'イタズラ増殖！',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      yield* ctx.searchDeckToStage({
        match: { kind: 'holomen', level: '1st', tag: 'Justice' },
        count: 1, triggerEnter: true,
        title: 'ステージに出す #Justice の1stホロメンを選択',
      });
    },
  },
};
