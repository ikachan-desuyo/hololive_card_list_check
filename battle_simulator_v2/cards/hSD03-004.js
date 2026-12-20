/** 猫又おかゆ (hSD03-004) 青・Debut・HP80 */
export default {
  number: 'hSD03-004',
  ai: { collabValue: ({ player }) => (player.deck.length > 0 ? 14 : 0) },
  collabEffect: {
    name: '僕と登校しよう…？',
    *run(ctx) {
      if (ctx.player.deck.length === 0) return;
      const ok = yield ctx.confirm('デッキの上から1枚を公開しますか？');
      if (!ok) return;
      const [top] = ctx.lookTopDeck(1);
      if (!top) return;
      ctx.flashReveal(top);
      if (top.kind === 'holomen' && (ctx.isBloomLevel(top, 'Debut') || ctx.isBloomLevel(top, 'Spot'))) {
        ctx.sendCheerFromCheerDeckTop(ctx.sourceHolomem);
      }
      ctx.deckToBottom([top]);
    },
  },
};
