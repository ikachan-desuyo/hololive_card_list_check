/** アンコール (hBP01-107) サポート・イベント */
export default {
  number: 'hBP01-107',
  ai: {
    roleTags: ['recycle'],
    supportValue({ player }) {
      if (!player.archive.some((c) => c.kind === 'cheer')) return 0;
      return player.cheerDeck.length <= 2 ? 30 : 5;
    },
  },
  support: {
    canUse(ctx) { return ctx.hasCards('archive', { kind: 'cheer' }); },
    *run(ctx) {
      const ret = yield* ctx.returnCheerToCheerDeckBottom({ from: 'archive', min: 1, max: 3 });
      if (ret.length > 0) ctx.shuffleCheerDeck();
    },
  },
};
