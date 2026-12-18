/** 鷹嶺ルイ (hBP03-035) 赤・1st・Buzz */
export default {
  number: 'hBP03-035',
  ai: {
    roleTags: ['draw'],
    synergyWith: { names: ['鷹嶺ルイ'] },
    confirmValue: ({ engine, idx }) => {
      const p = engine.state.players[idx];
      return p.hand.length >= 2 && p.deck.length >= 3 ? 12 : -15;
    },
  },
  arts: {
    'challenger': {
      *run(ctx) {
        if (!ctx.player.oshi || !ctx.nameIs(ctx.player.oshi, '鷹嶺ルイ')) return;
        const paid = yield* ctx.payCost({
          type: 'hand',
          count: 2,
          optional: true,
          title: '手札2枚をアーカイブしてデッキを3枚引きますか？',
        });
        if (!paid.paid) return;
        ctx.draw(3);
      },
    },
  },
};
