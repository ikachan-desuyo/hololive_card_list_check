/** 白銀ノエル (hBP01-098) 無色・Spot */
export default {
  number: 'hBP01-098',
  ai: { roleTags: ['ramp'] },
  collabEffect: {
    name: 'それは「俺」',
    *run(ctx) {
      yield* ctx.sendCheerFromArchive({
        optional: true,
        title: 'アーカイブから送るエールを選択（任意）',
      });
    },
  },
};
