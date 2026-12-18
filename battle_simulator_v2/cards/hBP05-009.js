/** 白銀ノエル (hBP05-009) 白・Debut */
export default {
  number: 'hBP05-009',
  ai: { roleTags: ['search'], synergyWith: { names: ['白銀ノエル'] } },
  collabEffect: {
    name: '夏深し',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', level: '1st', name: '白銀ノエル' },
        count: 1,
        title: '手札に加える1stの〈白銀ノエル〉を選択（任意）',
      });
    },
  },
};
