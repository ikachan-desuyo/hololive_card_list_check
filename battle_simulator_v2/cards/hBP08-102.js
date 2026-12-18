/**
 * クールなパーカー (hBP08-102) サポート・ツール
 * アーツ+10。Buzzホロメンなら[T1]相手ダウン時2ドロー
 */
export default {
  number: 'hBP08-102',
  attached: { artsPlus: () => 10 },
  triggers: {
    *onOpponentDown(ctx) {
      if (!ctx.sourceHolomem?.stack?.[0]?.buzz) return;
      const key = ctx.sourceCard || 'hBP08-102:onOpponentDownDraw';
      yield* ctx.withOncePerTurn(key, (c) => { c.draw(2); });
    },
  },
};
