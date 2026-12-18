/** ラオーラ・パンテーラ (hBP06-011) 白・1st */
export default {
  number: 'hBP06-011',
  ai: { roleTags: ['search'], synergyWith: { tags: ['Justice'] } },
  collabEffect: {
    name: 'RAORAO',
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', level: ['Debut', '1st'], tag: 'Justice' },
        count: 1,
        title: '手札に加える #Justice の[Debut/1st]ホロメンを選択（任意）',
      });
    },
  },
};
