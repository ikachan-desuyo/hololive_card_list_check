/**
 * 鷹嶺ルイ (hBP08-062) 紫・Debut・HP130
 * コラボエフェクト「ダウンさせられる覚悟」: 手札1枚アーカイブ可→エクストラ無制限Debut1枚をステージへ
 */
const isExtraUnlimitedDebut = (c, ctx) =>
  c.kind === 'holomen' && ctx.isBloomLevel(c, 'Debut')
  && (c.keywords || []).some((k) => k.subtype === 'エクストラ' && `${k.name || ''}${k.text || ''}`.includes('デッキに何枚でも入れられる'));

export default {
  number: 'hBP08-062',
  ai: { collabValue: ({ engine, player }) => (player.hand.length >= 1 && player.deck.length > 0 && engine._stageCount(player) < 6 ? 55 : 0) },
  collabEffect: {
    name: 'ダウンさせられる覚悟',
    *run(ctx) {
      const paid = yield* ctx.payCost({
        type: 'hand', count: 1, optional: true,
        title: 'ダウンさせられる覚悟: 手札1枚をアーカイブして発動しますか？',
      });
      if (!paid.paid) return;
      yield* ctx.searchDeckToStage({
        match: (c, cctx) => isExtraUnlimitedDebut(c, cctx),
        count: 1,
        title: 'ステージに出すDebutホロメンを選択',
      });
    },
  },
};
