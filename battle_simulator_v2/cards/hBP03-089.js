/** ファンミーティング (hBP03-089) サポート・イベント・LIMITED */
export default {
  number: 'hBP03-089',
  ai: {
    roleTags: ['search'],
    supportValue({ player }) {
      return player.deck.length > 0 ? 16 : 0;
    },
  },
  support: {
    canUse(ctx) { return ctx.player.deck.length > 0; },
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { supportType: 'ファン' },
        title: 'デッキからファン1枚を公開して手札に加える',
      });
    },
  },
};
