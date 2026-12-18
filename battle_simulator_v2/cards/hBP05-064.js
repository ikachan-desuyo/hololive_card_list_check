/** 不知火フレア (hBP05-064) 黄・Debut */
export default {
  number: 'hBP05-064',
  ai: { roleTags: ['search'] },
  collabEffect: {
    name: 'Canvas',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', level: 'Debut' },
        count: 2,
        distinctBy: 'name',
        title: '手札に加えるDebutホロメンを選択（異なる名前・任意）',
      });
    },
  },
};
