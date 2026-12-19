/**
 * シオリ・ノヴェラ (hBP07-061) 青・1st・HP140
 * ブルームエフェクト「A New Chapter Begins!」: 推し〈シオリ・ノヴェラ〉ならデッキ上4枚→サポート1枚手札・残り下戻し
 * アーツ「逃がす訳がないでしょう？」(20): 相手バック1人に特殊20
 */
export default {
  number: 'hBP07-061',
  ai: { bloomValue: ({ engine, player }) => (player.deck.length > 0 && player.oshi && engine._nameIs(player.oshi, 'シオリ・ノヴェラ') ? 55 : 0) },
  bloomEffect: {
    name: 'A New Chapter Begins!',
    *run(ctx) {
      if (!ctx.player.oshi || !ctx.nameIs(ctx.player.oshi, 'シオリ・ノヴェラ')) return;
      yield* ctx.lookTopDeckAndPick({
        count: 4, pick: 1, upTo: true,
        match: { kind: 'support' },
        dest: 'hand', rest: 'bottom', orderRest: true,
        title: '手札に加えるサポートカード1枚を選択（任意）',
      });
    },
  },
  arts: {
    '逃がす訳がないでしょう？': {
      *run(ctx) {
        yield* ctx.dealSpecialDamageTo({
          target: { zone: 'back' },
          amount: 20,
          title: '特殊ダメージ20を与える相手のバックホロメンを選択',
        });
      },
    },
  },
};
