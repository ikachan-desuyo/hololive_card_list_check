/**
 * ビッグゴッドミオーンの占い (hBP07-098) サポート・イベント・LIMITED
 * 条件: 推し〈大神ミオ〉
 * 効果: デッキ上3枚公開→公開サポート1枚につき自全員アーツ+20→好きな順で上戻し
 */
export default {
  number: 'hBP07-098',
  support: {
    canUse: (ctx) => !!ctx.player.oshi && ctx.nameIs(ctx.player.oshi, '大神ミオ') && ctx.player.deck.length > 0,
    *run(ctx) {
      const revealed = ctx.lookTopDeck(3);
      for (const c of revealed) ctx.flashReveal(c);
      const supportCount = revealed.filter((c) => c.kind === 'support').length;
      if (supportCount > 0) {
        yield* ctx.buffHolomems({
          target: {}, kind: 'artsPlus', amount: supportCount * 20,
          description: `このターン、自分のステージのホロメン全員のアーツ+${supportCount * 20}（公開したサポート${supportCount}枚）`,
        });
      }
      const ordered = yield* ctx.orderCardsFlow(revealed, 'デッキの上に戻す順番');
      ctx.deckToTop(ordered);
      ctx.log(`${ctx.player.name}: 公開した${revealed.length}枚をデッキの上に戻した`);
    },
  },
  ai: {
    supportValue({ engine, player }) {
      if (!player.oshi || !engine._nameIs(player.oshi, '大神ミオ')) return 0;
      if (engine._stageCount(player) === 0 || player.deck.length === 0) return 0;
      const supports = player.deck.filter((c) => c.kind === 'support').length;
      return Math.round(Math.min(3, player.deck.length) * (supports / player.deck.length) * 20);
    },
  },
};
