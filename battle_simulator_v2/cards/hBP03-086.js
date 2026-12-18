/** デュアルモニターパソコン (hBP03-086) サポート・アイテム・LIMITED */
function isExtraUnlimitedDebut(engine, c) {
  if (c.kind !== 'holomen' || !engine._hasBloomLevel(c, 'Debut')) return false;
  return (c.keywords || []).some((k) =>
    k.subtype === 'エクストラ' && `${k.name || ''}${k.text || ''}`.includes('デッキに何枚でも入れられる'));
}

export default {
  number: 'hBP03-086',
  ai: {
    developSupport: true,
    roleTags: ['search'],
    supportValue({ engine, player }) {
      if (engine._stageCount(player) >= 6) return 0;
      const hits = player.deck.filter((c) => isExtraUnlimitedDebut(engine, c)).length;
      return hits > 0 ? (engine._stageCount(player) <= 4 ? 26 : 16) : 0;
    },
  },
  support: {
    canUse(ctx) {
      return ctx.engine._stageCount(ctx.player) < 6 && ctx.player.deck.length > 0;
    },
    *run(ctx) {
      yield* ctx.searchDeckToStage({
        match: (c, cctx) => isExtraUnlimitedDebut(cctx.engine, c),
        min: 1,
        max: 2,
        triggerEnter: true,
        title: 'ステージに出すエクストラ持ちDebutホロメンを選択',
      });
    },
  },
};
