/** ロボ子さん (hBP06-062) 紫・Debut */
export default {
  number: 'hBP06-062',
  ai: { roleTags: ['search'], synergyWith: { names: ['ろぼさー'] } },
  collabEffect: {
    name: 'ロボ子と一緒にあそぼ',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      yield* ctx.searchDeckToHand({ match: { name: 'ろぼさー' }, count: 2, title: '手札に加える〈ろぼさー〉を選択' });
    },
  },
};
