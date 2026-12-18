/** ごきげんカレー (hSD19-010) サポート・イベント（#食べ物） */
export default {
  number: 'hSD19-010',
  ai: {
    supportValue({ engine, player }) {
      const maxDmg = engine._stageHolomems(player).reduce((m, h) => Math.max(m, h.damage || 0), 0);
      return maxDmg > 0 ? Math.min(maxDmg, 30) : 0;
    },
  },
  support: {
    canUse: (ctx) => ctx.holomems('self', { damaged: true }).length > 0,
    *run(ctx) {
      yield* ctx.healTargets({ amount: 30, count: 1, title: 'HPを30回復するホロメンを選択' });
    },
  },
};
