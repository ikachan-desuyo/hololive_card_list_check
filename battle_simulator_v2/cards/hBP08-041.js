/**
 * 小鳥遊キアラ (hBP08-041) 赤・Debut・HP130
 * ギフト「不死鳥式エアロビ」: 相手ターンダウン時、アーカイブのかわりに手札に戻せる
 * アーツ「"熱狂的な夜"は実在する!!!」(20): デッキ上1枚をアーカイブ
 */
export default {
  number: 'hBP08-041',
  triggers: {
    *onDown(ctx) {
      if (ctx.state.turnPlayer === ctx.playerIdx) return;
      const h = ctx.sourceHolomem;
      const card = ctx.sourceCard;
      if (!h || !card || !h.stack.includes(card)) return;
      const use = yield ctx.confirm(`${card.name} をアーカイブするかわりに手札に戻しますか？`, '手札に戻す', 'アーカイブする');
      if (!use) return;
      const i = h.stack.indexOf(card);
      if (i !== -1) {
        h.stack.splice(i, 1);
        ctx.addToHand(card, { reveal: false });
        ctx.log(`${card.name} をアーカイブするかわりに手札に戻した`);
      }
    },
  },
  arts: {
    '"熱狂的な夜"は実在する!!!': {
      *run(ctx) {
        yield* ctx.revealTopDeckAndProcess({ count: 1, useRevealBonus: false, match: () => true, dest: 'archive' });
      },
    },
  },
};
