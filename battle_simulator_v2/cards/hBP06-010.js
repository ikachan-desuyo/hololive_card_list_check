/** ラオーラ・パンテーラ (hBP06-010) 白・Debut */
export default {
  number: 'hBP06-010',
  ai: { roleTags: ['search'] },
  collabEffect: {
    name: '夢みたいな最高のチーム',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      yield* ctx.searchDeckToStage({
        match: { kind: 'holomen', level: ['Debut', 'Spot'] },
        count: 1,
        title: 'ステージに出す[Debut/Spot]ホロメンを選択（任意）',
      });
    },
  },
};
