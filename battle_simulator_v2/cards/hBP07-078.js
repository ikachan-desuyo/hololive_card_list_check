/**
 * 桃鈴ねね (hBP07-078) 黄・Debut・HP110
 * コラボエフェクト「君もこっちにおいで～！」: デッキ上5枚→〈ねっ子〉1枚手札・残り下戻し
 */
export default {
  number: 'hBP07-078',
  ai: { collabValue: ({ player }) => (player.deck.length > 0 ? 55 : 0) },
  collabEffect: {
    name: '君もこっちにおいで～！',
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 5, pick: 1, upTo: true,
        match: { name: 'ねっ子' },
        dest: 'hand', rest: 'bottom', orderRest: true,
        title: '手札に加える〈ねっ子〉を選択',
      });
    },
  },
};
