/**
 * クリエイターパソコン (hBP08-091) サポート・アイテム
 * デッキからエクストラ無制限Debut1枚をステージへ→シャッフル→アーカイブのDebut1枚をステージへ
 */
const isExtraUnlimitedDebut = (c, ctx) =>
  c.kind === 'holomen' && ctx.isBloomLevel(c, 'Debut')
  && (c.keywords || []).some((k) => k.subtype === 'エクストラ' && `${k.name || ''}${k.text || ''}`.includes('デッキに何枚でも入れられる'));

export default {
  number: 'hBP08-091',
  ai: { supportValue: () => 40 },
  support: {
    canUse: (ctx) => ctx.player.deck.length > 0
      || (ctx.engine._stageCount(ctx.player) < 6 && ctx.hasCards('archive', { kind: 'holomen', level: 'Debut' })),
    *run(ctx) {
      yield* ctx.searchDeckToStage({
        match: (c, cctx) => isExtraUnlimitedDebut(c, cctx),
        count: 1,
        title: 'デッキからステージに出すDebutホロメンを選択',
      });
      yield* ctx.recoverArchiveToStage({
        match: { kind: 'holomen', level: 'Debut' },
        count: 1,
        title: 'アーカイブからステージに出すDebutホロメンを選択',
      });
    },
  },
};
