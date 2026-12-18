/**
 * ギリわるロボ (hBP07-094) サポート・イベント・LIMITED
 * 自手札全部をデッキに戻しシャッフルして4ドロー（ライフ3以下ならかわりにお互い）
 */
export default {
  number: 'hBP07-094',
  ai: { supportValue: ({ player }) => (player.life.length <= 3 ? 22 : 14) },
  support: {
    canUse: (ctx) => ctx.player.deck.length > 0 || ctx.player.hand.length > 1
      || (ctx.player.life.length <= 3 && (ctx.opponent.deck.length > 0 || ctx.opponent.hand.length > 0)),
    *run(ctx) {
      const both = ctx.player.life.length <= 3;
      const rSelf = yield* ctx.returnCardsToDeck({ from: 'hand', all: true, dest: 'shuffle', order: false, side: 'self' });
      if (rSelf.length === 0) ctx.shuffleDeck();
      if (both) {
        const rOpp = yield* ctx.returnCardsToDeck({ from: 'hand', all: true, dest: 'shuffle', order: false, side: 'opp' });
        if (rOpp.length === 0) {
          ctx.engine._shuffle(ctx.opponent.deck);
          ctx.log(`${ctx.opponent.name}: デッキをシャッフル`);
        }
        ctx.draw(4, { side: 'both' });
      } else {
        ctx.draw(4);
      }
    },
  },
};
