/** 白上フブキ (hBP05-068) 黄・Debut */
export default {
  number: 'hBP05-068',
  ai: { roleTags: ['search'], collabValue: ({ player, holomem }) => ((holomem?.attachments || []).some((a) => a.supportType === 'マスコット') && player.deck.length > 0 ? 18 : 0), },
  collabEffect: {
    name: 'ゆるゆる休養日',
    *run(ctx) {
      if (!ctx.hasAttachment(ctx.sourceHolomem, { supportType: 'マスコット' })) return;
      const [card] = ctx.lookTopDeck(1, { useRevealBonus: false });
      if (!card) return;
      const top = yield ctx.confirm(`デッキの上を見た: ${card.name} — どちらに戻す？`, 'デッキの上に戻す', 'デッキの下に戻す');
      if (top) ctx.deckToTop([card]);
      else ctx.deckToBottom([card]);
    },
  },
};
