/**
 * 白銀ノエル (hBP09-031) ホロメン・緑・2nd (HP: 220)
 * ギフト「究極の牛丼道」[ターンに1回]:
 *   このホロメンが〈牛丼〉の能力で回復するHP+100。
 * アーツ「牛丼は～飲み物！」(緑緑緑無 10+):
 *   自分の推しホロメンが〈白銀ノエル〉で、このホロメンの残りHPが200以上なら、このアーツ+200。
 */
export default {
  number: 'hBP09-031',

  auraHealAmountDelta(src, holomem, sourceCard, engine) {
    if (src !== holomem || !sourceCard || !engine._nameIs(sourceCard, '牛丼')) return 0;
    if ((holomem.damage || 0) <= 0) return 0;
    const ownerIdx = engine.state.players.findIndex((p) => engine._stageHolomems(p).includes(src));
    if (ownerIdx < 0) return 0;
    const key = `hBP09-031:gyudon:${src.uid}`;
    if (engine.state.modifiers.some((m) => m.kind === 'oncePerTurnUsed' && m.key === key && m.ownerIdx === ownerIdx)) {
      return 0;
    }
    engine.state.modifiers.push({
      duration: 'turn',
      kind: 'oncePerTurnUsed',
      key,
      ownerIdx,
    });
    return 100;
  },

  arts: {
    '牛丼は～飲み物！': {
      dmgBonus(ctx) {
        if (!ctx.nameIs(ctx.player.oshi, '白銀ノエル')) return 0;
        const h = ctx.sourceHolomem;
        if (!h) return 0;
        const remain = ctx.engine.effectiveHp(h) - (h.damage || 0);
        return remain >= 200 ? 200 : 0;
      },
    },
  },

  ai: {
    roleTags: ['wall', 'finisher'],
    synergyWith: { names: ['白銀ノエル', '牛丼'], tags: ['3期生'] },
  },
};
