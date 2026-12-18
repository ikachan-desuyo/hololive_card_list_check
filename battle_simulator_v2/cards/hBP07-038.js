/**
 * 赤井はあと (hBP07-038) 赤・1st・HP150
 * ブルームエフェクト「幻獣グルメハンター」: サイコロ奇数→相手センターに特殊20／偶数→1ドロー
 * アーツ「hololiveEN0」(30): 自#EN全員アーツ+20
 */
export default {
  number: 'hBP07-038',
  ai: { bloomValue: 40 },
  bloomEffect: {
    name: '幻獣グルメハンター',
    *run(ctx) {
      yield* ctx.rollDiceCheck({
        branches: [
          { test: (v) => v % 2 === 1, *run(c) { yield* c.dealSpecialDamageTo({ target: { zone: 'center' }, select: 'unique', amount: 20 }); } },
          { test: (v) => v % 2 === 0, run(c) { c.draw(1); } },
        ],
      });
    },
  },
  arts: {
    'hololiveEN0': {
      *run(ctx) {
        yield* ctx.buffHolomems({
          target: { tag: 'EN' }, kind: 'artsPlus', amount: 20,
          description: 'このターン、自分のステージの#ENホロメン全員のアーツ+20',
        });
      },
    },
  },
};
