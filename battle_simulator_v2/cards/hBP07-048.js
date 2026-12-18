/**
 * エリザベス・ローズ・ブラッドフレイム (hBP07-048) 赤・1st・Buzz・HP260
 * ギフト「Queen of Impersonation」: 自#EN全員のアーツを使える
 * アーツ「Because I love people's voices」(60): アーカイブの#ENホロメン1枚を手札へ
 */
export default {
  number: 'hBP07-048',
  artsBorrow: (_self, other) => (other.stack[0].tags || []).includes('EN'),
  arts: {
    "Because I love people's voices": {
      *run(ctx) {
        yield* ctx.recoverArchiveToHand({
          match: { kind: 'holomen', tag: 'EN' },
          count: 1,
          title: 'アーカイブから手札に戻す#ENホロメンを選択',
        });
      },
    },
  },
};
