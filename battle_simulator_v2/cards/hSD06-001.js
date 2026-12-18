/** 風真いろは (hSD06-001) 推しホロメン・緑 */
export default {
  number: 'hSD06-001',
  ai: { roleTags: ['wall'] },
  oshiSkill: {
    name: 'グリーンマイク',
    aiSkip: (eng, idx) => { const c = eng.state.players[idx].center; return !c || c.rested || !eng._hasColor(c, '緑'); },
    *run(ctx) {
      yield* ctx.addTurnBuff({ target: { zone: 'center', color: '緑' }, select: 'all', kind: 'artsPlus', amount: 20, description: 'このターンの間、自分の緑センターホロメンのアーツ+20' });
    },
  },
  spOshiSkill: {
    name: 'みんな頑張ろー！',
    aiSkip: (eng, idx) => !eng._stageHolomems(eng.state.players[idx]).some((h) => eng._hasColor(h, '緑') && (h.damage || 0) > 0),
    *run(ctx) {
      yield* ctx.healTargets({ target: { color: '緑' }, select: 'all', amount: 20 });
    },
  },
};
