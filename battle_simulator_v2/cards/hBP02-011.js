/** 白上フブキ (hBP02-011) 白・1st */
export default {
  number: 'hBP02-011',
  ai: { roleTags: ['search'], synergyWith: { tags: ["白上'sキャラクター"] } },
  bloomEffect: {
    name: '白上から目をそらしちゃ',
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { tag: "白上'sキャラクター" },
        title: "デッキから #白上'sキャラクター を持つカード1枚を選び手札に加える",
      });
    },
  },
};
