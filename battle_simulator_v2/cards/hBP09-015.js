/**
 * 轟はじめ (hBP09-015) ホロメン・白・Debut (HP: 130)
 * ギフト「たゆまぬダンストレーニング」:
 *   自分のステージにホロメンが3人以上いるなら、このホロメンのバトンタッチに必要な無色-1。
 * アーツ「軽やかなステップ」(白 20+):
 *   このターンに自分のホロメンがバトンタッチしていたなら、このアーツ+20。
 */
export default {
  number: 'hBP09-015',

  // layers.js 側で batonCostReduceAura が接続された際にもそのまま機能する正式フック
  batonCostReduceAura(src, target, engine) {
    if (src !== target) return [];
    const ownerIdx = engine.state.players.findIndex((p) => engine._stageHolomems(p).includes(src));
    if (ownerIdx < 0) return [];
    return engine._stageCount(engine.state.players[ownerIdx]) >= 3
      ? [{ color: '無色', amount: 1 }]
      : [];
  },

  triggers: {
    onEnter(ctx) {
      const self = ctx.sourceHolomem;
      if (!self) return;
      const already = ctx.state.modifiers.some(
        (m) => m.kind === 'batonCostReduce' && m.sourceKey === `hBP09-015:${self.uid}`,
      );
      if (already) return;
      ctx.state.modifiers.push({
        duration: 'permanent',
        sourceKey: `hBP09-015:${self.uid}`,
        kind: 'batonCostReduce',
        color: '無色',
        amount: 1,
        ownerIdx: ctx.playerIdx,
        targetUids: [self.uid],
        match: (h) => h === self
          && h.stack?.[0]?.number === 'hBP09-015'
          && ctx.engine._stageCount(ctx.engine.state.players[ctx.playerIdx]) >= 3,
        description: 'ステージ3人以上でバトンタッチ必要無色-1',
      });
    },
  },

  arts: {
    '軽やかなステップ': {
      dmgBonus(ctx) {
        return ctx.player.usedBatonTouchThisTurn ? 20 : 0;
      },
    },
  },

  ai: {
    roleTags: ['ramp'],
    synergyWith: { names: ['轟はじめ'], tags: ['ReGLOSS'] },
  },
};
