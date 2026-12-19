/**
 * オーロ・クロニー (hBP07-053) 青・1st・HP150
 * ブルームエフェクト「時を超えた約束」: 自#Promise 1人アーツ+20
 * アーツ「Everlasting Flower」(50): エールデッキ上1枚を自#Promiseへ送る
 */
export default {
  number: 'hBP07-053',
  ai: { bloomValue: 35, cheerGain: 1 },
  bloomEffect: {
    name: '時を超えた約束',
    *run(ctx) {
      yield* ctx.buffHolomems({
        target: { tag: 'Promise' },
        select: 'choose',
        kind: 'artsPlus',
        amount: 20,
        title: 'このターン アーツ+20する #Promise ホロメンを選択',
      });
    },
  },
  arts: {
    'Everlasting Flower': {
      *run(ctx) {
        if (ctx.player.cheerDeck.length === 0) return;
        const target = yield ctx.chooseHolomem({
          side: 'self',
          filter: (e) => ctx.hasTag(e.top, 'Promise'),
          title: 'エールデッキの上から1枚を送る #Promise ホロメンを選択',
          intent: 'cheerTarget',
        });
        if (target) ctx.sendCheerFromCheerDeckTop(target.holomem);
      },
    },
  },
};
