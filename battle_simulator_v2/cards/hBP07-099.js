/**
 * ブヒー！ (hBP07-099) サポート・イベント・LIMITED
 * 2ドロー→直前相手ターンにダウンありなら自1人アーツ+20→それが〈ラプラス・ダークネス〉ならさらに2ドロー
 */
export default {
  number: 'hBP07-099',
  ai: { supportValue: ({ player }) => ((player.downedCardsLastOppTurn || []).length > 0 ? 35 : 20) },
  support: {
    canUse: (ctx) => ctx.player.deck.length > 0 || (ctx.player.downedCardsLastOppTurn || []).length > 0,
    *run(ctx) {
      ctx.draw(2);
      const downed = ctx.player.downedCardsLastOppTurn || [];
      if (downed.length === 0) return;
      yield* ctx.buffHolomems({
        target: {}, select: 'choose', kind: 'artsPlus', amount: 20,
        title: 'このターン アーツ+20する自分のホロメンを選択',
        description: 'ブヒー！: このターン このホロメンのアーツ+20',
      });
      if (downed.some((c) => ctx.nameIs(c, 'ラプラス・ダークネス'))) ctx.draw(2);
    },
  },
};
