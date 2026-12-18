/** 七詩ムメイ (hBP01-018) 白・1st */
export default {
  number: 'hBP01-018',
  ai: { confirmValue: () => 12, roleTags: ['draw'] },
  arts: {
    '思い出の欠片': {
      *run(ctx) {
        if (ctx.player.deck.length === 0) return;
        const ok = yield ctx.confirm('デッキの上から1枚を公開しますか？');
        if (!ok) return;
        const [card] = ctx.lookTopDeck(1);
        if (!card) return;
        if (ctx.hasTag(card, 'Promise')) ctx.addArtBonus(20, '#Promiseを公開');
        ctx.addToHand(card);
      },
    },
  },
};
