/** 星街すいせい (hBP01-077) 青・Debut */
export default {
  number: 'hBP01-077',
  ai: {
    roleTags: ['draw'],
    confirmValue: ({ engine, idx }) => (engine.state.players[idx].deck.length >= 2 ? 14 : -10),
    collabValue: ({ engine, player, holomem }) => (player.oshi && engine._nameIs(player.oshi, '星街すいせい') && (holomem?.cheers || []).some((c) => engine.effects.cheerEffectiveColors(holomem, c).has('青')) ? 20 : 0),
  },
  collabEffect: {
    name: '煌きのワードローブ',
    *run(ctx) {
      if (!ctx.player.oshi || !ctx.nameIs(ctx.player.oshi, '星街すいせい')) return;
      const paid = yield* ctx.payCost({
        type: 'selfCheer',
        match: (c) => ctx.cheerEffectiveColors(ctx.sourceHolomem, c).has('青'),
        count: 1,
        optional: true,
        title: '青エール1枚をアーカイブしてデッキを2枚引きますか？',
      });
      if (paid.paid) ctx.draw(2);
    },
  },
};
