/** 風真いろは (hBP06-023) 緑・Debut */
export default {
  number: 'hBP06-023',
  ai: { roleTags: ['search'], synergyWith: { names: ['風真いろは'] } },
  collabEffect: {
    name: 'ホップすてっぷジャンプ！',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', buzz: true, name: '風真いろは' },
        count: 1,
        title: '手札に加えるBuzzの〈風真いろは〉を選択（任意）',
      });
    },
  },
};
