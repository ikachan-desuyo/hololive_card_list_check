/** 百鬼あやめ (hBP06-035) 赤・Debut */
export default {
  number: 'hBP06-035',
  ai: { roleTags: ['search'], synergyWith: { names: ['百鬼あやめ'] } },
  collabEffect: {
    name: 'かわ余',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      yield* ctx.searchDeckToAttach({
        match: { supportType: ['ツール', 'マスコット', 'ファン'] },
        target: { name: '百鬼あやめ' },
        count: 1,
        triggerAttach: true,
        title: '〈百鬼あやめ〉に付ける[ツール/マスコット/ファン]を選択（任意）',
      });
    },
  },
};
