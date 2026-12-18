/**
 * 雪花ラミィ (hBP09-083) ホロメン・黄・2nd (HP: 200)
 * ギフト「顔が肝臓」:
 *   自分のアーカイブの#ラミィのお酒を持つサポートが4枚以下なら、
 *   このホロメンのアーツに必要な無色+2。
 */
export default {
  number: 'hBP09-083',

  artsCostDeltaAura(src, target, engine) {
    if (src !== target) return [];
    const ownerIdx = engine.state.players.findIndex((p) => engine._stageHolomems(p).includes(src));
    if (ownerIdx < 0) return [];
    const sakeCount = (engine.state.players[ownerIdx].archive || []).filter(
      (c) => c.kind === 'support' && (c.tags || []).includes('ラミィのお酒'),
    ).length;
    return sakeCount <= 4 ? [{ color: '無色', delta: 2 }] : [];
  },

  arts: {
    '酒、酒、つまみ、酒、酒、酒！': {
      *run(ctx) {
        const v = yield* ctx.rollDice();
        if (v === 6) ctx.addArtBonus(100, '酒、酒、つまみ、酒、酒、酒！（出目6: +100）');
        else if (v === 1) ctx.addArtBonus(-100, '酒、酒、つまみ、酒、酒、酒！（出目1: -100）');
      },
    },
  },

  ai: {
    roleTags: ['finisher'],
    synergyWith: { names: ['雪花ラミィ'], tags: ['ラミィのお酒', '5期生'] },
  },
};
