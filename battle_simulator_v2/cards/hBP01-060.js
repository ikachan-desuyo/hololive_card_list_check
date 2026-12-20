/** 鷹嶺ルイ (hBP01-060) 赤・1st */
export default {
  number: 'hBP01-060',
  ai: {
    roleTags: ['draw'],
    confirmValue: ({ engine, idx }) => (engine.state.players[idx].deck.length >= 2 ? 16 : -10),
    bloomValue: ({ engine, player, holomem }) => (holomem && engine._hasBloomLevel(holomem, 'Debut') && player.hand.length > 0 && player.deck.length > 0 ? 34 : 0),
  },
  bloomEffect: {
    name: '本当にみんなのおかげ！！',
    *run(ctx) {
      if (!ctx.isBloomLevel(ctx.sourceHolomem?.stack[1], 'Debut')) return;
      const paid = yield* ctx.payCost({
        type: 'hand',
        count: 1,
        optional: true,
        title: '手札1枚をアーカイブしてデッキを2枚引きますか？',
      });
      if (paid.paid) ctx.draw(2);
    },
  },
};
