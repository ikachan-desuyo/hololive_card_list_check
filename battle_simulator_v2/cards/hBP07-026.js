/**
 * 大神ミオ (hBP07-026) 緑・1st
 * ブルームエフェクト「早く来ないかな…」: デッキから[〈ハトタウロス〉か〈ミオファ〉]1枚サーチ
 */
export default {
  number: 'hBP07-026',
  ai: { bloomValue: ({ player }) => (player.deck.length > 0 ? 55 : 0) },
  bloomEffect: {
    name: '早く来ないかな…',
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { name: ['ハトタウロス', 'ミオファ'] },
        count: 1,
        title: '手札に加える〈ハトタウロス〉か〈ミオファ〉を選択',
      });
    },
  },
};
