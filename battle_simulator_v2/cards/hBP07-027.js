/**
 * 大神ミオ (hBP07-027) 緑・1st・HP160
 * ブルームエフェクト「ハートの女王の采配」: 自身以外の自バック1人アーツ+30
 * アーツ「女王陛下と呼びなさい」(70): [センター限定]ダウン時1ドロー
 */
export default {
  number: 'hBP07-027',
  ai: { bloomValue: ({ player, holomem }) => ((player.back || []).some((h) => h && h !== holomem) ? 40 : 0) },
  bloomEffect: {
    name: 'ハートの女王の采配',
    *run(ctx) {
      yield* ctx.buffHolomems({
        target: { zone: 'back', excludeSelf: true },
        select: 'choose',
        kind: 'artsPlus',
        amount: 30,
        title: 'このターン アーツ+30するバックホロメンを選択',
      });
    },
  },
  arts: {
    '女王陛下と呼びなさい': {
      *onDownDealt(ctx) {
        if (!ctx.inSourceZone('center')) return;
        ctx.draw(1);
      },
    },
  },
};
