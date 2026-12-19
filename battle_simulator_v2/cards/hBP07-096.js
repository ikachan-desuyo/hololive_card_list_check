/**
 * ちゃま旅 (hBP07-096) サポート・イベント
 * 自バック〈赤井はあと〉1人のスタック全部を好きな順でデッキ下→自〈赤井はあと〉全員アーツ必要無色-1 (Q584, Q774)
 */
export default {
  number: 'hBP07-096',
  ai: { supportValue: () => 24 },
  support: {
    canUse: (ctx) => ctx.findHolomems('self', { name: '赤井はあと' }).length > 0,
    *run(ctx) {
      const target = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => e.pos.zone === 'back' && ctx.nameIs(e.top, '赤井はあと'),
        title: 'デッキの下に戻す〈赤井はあと〉（バック）を選択',
        intent: 'returnToDeck',
      });
      if (target) {
        const h = target.holomem;
        const ordered = yield* ctx.orderCardsFlow([...h.stack], 'デッキの下に戻す順番');
        h.stack = ordered;
        yield* ctx.returnHolomemToDeck(h, { bottom: true });
      }
      yield* ctx.buffHolomems({
        target: { name: '赤井はあと' }, kind: 'artCostReduce', amount: 1,
        extra: { color: '無色' },
        description: 'このターン、〈赤井はあと〉全員のアーツ必要無色-1',
      });
    },
  },
};
