/** 響咲リオナ (hBP06-016) 白・Debut */
export default {
  number: 'hBP06-016',
  ai: { roleTags: ['search'], synergyWith: { tags: ['FLOW', 'GLOW'] } },
  collabEffect: {
    name: '一緒に共闘しよ',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', hasCollabEffect: true, allTags: ['FLOW', 'GLOW'] },
        count: 1,
        title: '手札に加える[コラボエフェクトと#FLOW #GLOW を持つホロメン]を選択（任意）',
      });
    },
  },
};
