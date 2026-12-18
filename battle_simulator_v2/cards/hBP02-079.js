/** 爆発の魔法 (hBP02-079) サポート・イベント（#魔法） */
export default {
  number: 'hBP02-079',
  ai: {
    roleTags: ['removal'],
    synergyWith: { tags: ['魔法'] },
    supportValue({ engine, player }) {
      const opp = engine.state.players.find((p) => p !== player);
      return opp && (opp.center || opp.collab) ? 25 : 0;
    },
  },
  support: {
    canUse(ctx) {
      if (ctx.countSupportThisTurn((c) => (c.tags || []).includes('魔法') && c.supportType === 'イベント') > 0) return false;
      return ctx.holomems('opp', { zone: ['center', 'collab'] }).length > 0;
    },
    *run(ctx) {
      yield* ctx.dealSpecialDamageTo({
        target: { zone: ['center', 'collab'] },
        amount: 20,
        noLifeOnDown: true,
        title: '特殊ダメージ20を与える相手のセンター/コラボホロメンを選択',
      });
    },
  },
};
