/** 尾丸ポルカ (hBP05-031) 赤・Debut */
export default {
  number: 'hBP05-031',
  ai: { roleTags: ['search'], synergyWith: { names: ['座員'] } },
  arts: {
    'あゝ素晴らしきアイドル人生かな': {
      *run(ctx) {
        if (!ctx.isFirstTurnGoingSecond()) return;
        yield* ctx.searchDeckToHand({
          match: { name: '座員' },
          count: 1,
          title: '手札に加える〈座員〉を選択（任意）',
        });
      },
    },
  },
};
