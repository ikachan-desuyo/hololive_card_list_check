/**
 * 小鳥遊キアラ (hBP08-043) 赤・1st・Buzz・HP240
 * コラボエフェクト「火ノ鳥剣舞」: アーカイブのホロメン10+なら自身アーツ赤-2
 * アーツ「生き抜く覚悟」(50): 自ステージ全員が#Mythならデッキ上1枚をホロパワーへ
 */
export default {
  number: 'hBP08-043',
  ai: { collabValue: ({ player }) => (player.archive.filter((c) => c.kind === 'holomen').length >= 10 ? 45 : 0) },
  collabEffect: {
    name: '火ノ鳥剣舞',
    *run(ctx) {
      if (ctx.countCards('archive', { kind: 'holomen' }) < 10) return;
      yield* ctx.buffHolomems({
        select: 'self', kind: 'artCostReduce', amount: 2,
        extra: { color: '赤' },
        description: `このターン、${ctx.sourceHolomem.stack[0].name} のアーツ必要赤-2`,
      });
    },
  },
  arts: {
    '生き抜く覚悟': {
      *run(ctx) {
        const stage = ctx.holomems('self');
        if (stage.length > 0 && stage.every((e) => ctx.hasTag(e.top, 'Myth'))) {
          ctx.millToHoloPower(1);
        }
      },
    },
  },
};
