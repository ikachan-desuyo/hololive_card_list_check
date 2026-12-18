/** 小鳥遊キアラ (hBP03-036) 赤・1st */
export default {
  number: 'hBP03-036',
  ai: { roleTags: ['search'], synergyWith: { names: ['小鳥遊キアラ'] } },
  bloomEffect: {
    name: 'ハッピータイム',
    *run(ctx) {
      yield* ctx.searchDeckToArchive({
        match: { name: '小鳥遊キアラ' },
        min: 0,
        max: 4,
        title: 'アーカイブする〈小鳥遊キアラ〉を選択（最大4枚・任意）',
      });
    },
  },
};
