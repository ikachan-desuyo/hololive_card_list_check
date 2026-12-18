/**
 * ラプラス・ダークネス (hBP07-073) 紫・1st・HP170
 * コラボエフェクト「ライブだー！！！！！！！！！」: このターン自身のアーツ必要無色-2
 * アーツ「吾輩の歌聴いてくれる奴いるううう！？！？」(30): デッキから〈ラプラス・ダークネス〉1枚サーチ
 */
export default {
  number: 'hBP07-073',
  ai: { collabValue: () => 45 },
  collabEffect: {
    name: 'ライブだー！！！！！！！！！',
    *run(ctx) {
      yield* ctx.buffHolomems({
        select: 'self', kind: 'artCostReduce', amount: 2,
        extra: { color: '無色' },
        description: `このターン、${ctx.sourceHolomem.stack[0].name} のアーツ必要 無色-2`,
      });
    },
  },
  arts: {
    '吾輩の歌聴いてくれる奴いるううう！？！？': {
      *run(ctx) {
        yield* ctx.searchDeckToHand({
          match: { name: 'ラプラス・ダークネス' },
          title: 'デッキから〈ラプラス・ダークネス〉を選択',
        });
      },
    },
  },
};
