/**
 * スイカバブル (hBP09-098) サポート・イベント・LIMITED
 * 自分のデッキを4枚引く。その後、自分のアーカイブにLIMITEDのサポートがあるなら、
 * 自分の手札4枚を好きな順でデッキの下に戻す。
 */
export default {
  number: 'hBP09-098',

  support: {
    canUse(ctx) {
      return ctx.player.deck.length > 0;
    },
    *run(ctx) {
      ctx.draw(4);
      if (ctx.hasCards('archive', { kind: 'support', limited: true })) {
        yield* ctx.returnCardsToDeck({
          from: 'hand',
          count: 4,
          dest: 'bottom',
          order: true,
          title: 'デッキの下に戻す手札を選択',
        });
      }
    },
  },

  ai: {
    roleTags: ['draw'],
    playValue: ({ player }) => (player.archive.some((c) => c.kind === 'support' && c.limited) ? 2 : 6),
  },
};
