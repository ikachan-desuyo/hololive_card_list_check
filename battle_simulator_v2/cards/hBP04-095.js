/** マスコットキャッチャー (hBP04-095) サポート・イベント・LIMITED */
export default {
  number: 'hBP04-095',
  ai: {
    roleTags: ['search'],
    supportValue: ({ player }) => player.deck.some((c) => c.kind === 'support' && c.supportType === 'マスコット') ? 24 : 0,
  },
  support: {
    canUse: (ctx) => ctx.player.deck.length > 0,
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { supportType: 'マスコット' },
        count: 1,
        title: '手札に加えるマスコットを選択',
      });
    },
  },
};
