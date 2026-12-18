/** 森カリオペ (hBP01-100) 無色・Spot */
export default {
  number: 'hBP01-100',
  ai: { roleTags: ['recycle'] },
  collabEffect: {
    name: 'ソウル収穫',
    *run(ctx) {
      const ret = yield* ctx.returnCheerToCheerDeckBottom({
        from: 'archive',
        min: 0,
        max: 3,
        optional: true,
      });
      if (ret.length > 0) ctx.shuffleCheerDeck();
    },
  },
};
