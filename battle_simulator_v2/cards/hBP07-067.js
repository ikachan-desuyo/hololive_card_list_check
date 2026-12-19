/**
 * AZKi (hBP07-067) 紫・1st・HP150
 * ブルームエフェクト「ROMANTiC NiGHT」: デッキ上4枚→〈AZKi〉1枚手札・残り下戻し
 * アーツ「君と二人きりの夜」(40): 手札1枚アーカイブ可→相手センター/コラボに特殊20
 */
export default {
  number: 'hBP07-067',
  ai: { bloomValue: ({ player }) => (player.deck.length > 0 ? 55 : 0) },
  bloomEffect: {
    name: 'ROMANTiC NiGHT',
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 4, pick: 1, upTo: true,
        match: { name: 'AZKi' },
        dest: 'hand', rest: 'bottom', orderRest: true,
        title: '公開して手札に加える〈AZKi〉を選択',
      });
    },
  },
  arts: {
    '君と二人きりの夜': {
      *run(ctx) {
        const paid = yield* ctx.payCost({
          type: 'hand', count: 1, optional: true,
          title: '手札1枚をアーカイブして特殊ダメージ20を与えますか？',
        });
        if (!paid.paid) return;
        yield* ctx.dealSpecialDamageTo({
          target: { zone: ['center', 'collab'] },
          amount: 20,
          title: '特殊ダメージ20を与える相手ホロメンを選択（センターかコラボ）',
        });
      },
    },
  },
};
