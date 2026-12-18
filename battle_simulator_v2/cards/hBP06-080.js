/** 大空スバル (hBP06-080) 黄・1st */
export default {
  number: 'hBP06-080',
  ai: { roleTags: ['search', 'finisher'], synergyWith: { names: ['スバルドダック', 'スバ友'] } },
  bloomEffect: {
    name: '手を繋ごう',
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { name: ['スバルドダック', 'スバ友'] },
        count: 1,
        title: '手札に加える〈スバルドダック〉か〈スバ友〉を選択',
      });
    },
  },
  arts: {
    'どこへだって行ける': {
      dmgBonus: (ctx) => (ctx.sourceHolomem?.attachments || []).filter((a) => ctx.nameIs(a, 'スバ友')).length * 20,
    },
  },
};
