/**
 * 癒月ちょこ (hBP07-070) 紫・1st・HP150
 * ブルームエフェクト「今日のご飯、何がいーい？」: デッキ上3枚→#料理ホロメン1枚手札・残り下戻し
 * アーツ「がんばって美味しいの作るね♡」(30): 自#料理1人のアーツ必要無色を今ターン使用#食べ物イベント枚数分軽減
 */
export default {
  number: 'hBP07-070',
  ai: { bloomValue: ({ player }) => (player.deck.length > 0 ? 50 : 0) },
  bloomEffect: {
    name: '今日のご飯、何がいーい？',
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 3, pick: 1, upTo: true,
        match: { kind: 'holomen', tag: '料理' },
        dest: 'hand', rest: 'bottom', orderRest: true,
        title: '手札に加える #料理 のホロメンを選択',
      });
    },
  },
  arts: {
    'がんばって美味しいの作るね♡': {
      *run(ctx) {
        const count = ctx.countSupportThisTurn((c) => c.supportType === 'イベント' && ctx.hasTag(c, '食べ物'));
        if (count <= 0) return;
        const target = yield ctx.chooseHolomem({
          side: 'self',
          filter: (e) => ctx.hasTag(e.top, '料理'),
          title: 'アーツ必要無色を減らす #料理 ホロメンを選択',
        });
        if (!target) return;
        yield* ctx.buffHolomems({
          target: { only: target.holomem },
          kind: 'artCostReduce',
          amount: count,
          extra: { color: '無色' },
          description: `このターン、${target.top.name} のアーツ必要無色-${count}`,
        });
      },
    },
  },
};
