/** 兎田ぺこら (hYS01-002) 推しホロメン・緑 */
export default {
  number: 'hYS01-002',
  ai: { roleTags: ['wall'] },
  oshiSkill: {
    name: 'グリーンバトン',
    canUse: () => true,
    aiSkip: (eng, idx) => { const c = eng.state.players[idx].collab; return !c || c.rested || !eng._hasColor(c, '緑'); },
    *run(ctx) {
      yield* ctx.addTurnBuff({ target: { zone: 'collab', color: '緑' }, select: 'all', kind: 'artsPlus', amount: 20, description: 'このターンの間、自分の緑コラボホロメンのアーツ+20' });
    },
  },
  spOshiSkill: {
    name: 'みんな頑張ろー！',
    canUse: () => true,
    aiSkip: (eng, idx) => !eng._stageHolomems(eng.state.players[idx]).some((h) => eng._hasColor(h, '緑') && (h.damage || 0) > 0),
    ai: {
      value({ engine, player }) {
        const damaged = engine._stageHolomems(player).filter((h) => engine._hasColor(h, '緑') && (h.damage || 0) > 0);
        if (damaged.length === 0) return -10;
        const totalHeal = damaged.reduce((s, h) => s + Math.min(20, h.damage || 0), 0);
        return totalHeal >= 60 ? 30 : totalHeal >= 40 ? 18 : -4;
      },
    },
    *run(ctx) {
      yield* ctx.healTargets({ target: { color: '緑' }, select: 'all', amount: 20 });
    },
  },
};
