/** ちょこのオムライス (hSD04-013) サポート・イベント（#食べ物） */
export default {
  number: 'hSD04-013',
  ai: {
    supportValue({ engine, player }) {
      const stage = engine._stageHolomems(player);
      const hasDamaged = stage.some((h) => h.damage > 0);
      const hasCooking = stage.some((h) => (h.stack?.[0]?.tags || []).includes('料理'));
      return (hasDamaged ? 22 : 8) + (hasCooking ? 8 : 0);
    },
  },
  support: {
    canUse: (ctx) => ctx.holomems('self', { damaged: true }).length > 0
      || (ctx.holomems('self').length > 0 && ctx.findHolomems('self', { tag: '料理' }).length > 0),
    *run(ctx) {
      const hasCooking = ctx.findHolomems('self', { tag: '料理' }).length > 0;
      const target = yield ctx.chooseHolomem({
        side: 'self',
        filter: hasCooking ? undefined : { damaged: true },
        title: hasCooking ? 'HP20回復＆アーツ+20するホロメンを選択' : 'HP20回復するホロメンを選択',
      });
      if (!target) return;
      ctx.heal(target.holomem, 20);
      if (hasCooking) {
        yield* ctx.addTurnBuff({ target: { only: target.holomem }, select: 'all', kind: 'artsPlus', amount: 20, description: `このターン、${target.top.name} のアーツ+20` });
      }
    },
  },
};
