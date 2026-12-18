/** ファンミーティング (hBP03-089) サポート・イベント・LIMITED */
const FAN_FILTER = (c) => c.kind === 'support' && c.supportType === 'ファン';

export default {
  number: 'hBP03-089',
  ai: {
    roleTags: ['search'],
    supportValue({ player }) {
      return player.deck.some(FAN_FILTER) ? 18 : 0;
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
