/** アイラニ・イオフィフティーン (hBP05-002) 推しホロメン */
export default {
  number: 'hBP05-002',
  ai: { roleTags: ['ramp', 'search'], synergyWith: { tags: ['ID1期生'] } },
  onDamageOshiSkill: {
    cost: 1,
    title: '推しスキル「IOFORIA~!」: エール1枚を他の#ID1期生に付け替えますか？',
    canUse: (engine, defIdx, target) => {
      if (engine.state.turnPlayer === defIdx || !(target.stack[0].tags || []).includes('ID1期生')) return false;
      if ((target.cheers || []).length === 0) return false;
      const p = engine.state.players[defIdx];
      return engine._stageHolomems(p).some((h) => h !== target && (h.stack[0].tags || []).includes('ID1期生'));
    },
    *run(ctx, { target }) {
      yield* ctx.moveCheers({
        from: { only: target },
        to: { tag: 'ID1期生' },
        match: () => true,
        count: 1,
        optional: false,
        excludeSameHost: true,
        title: '付け替えるエールを選択',
      });
    },
  },
  spOshiSkill: {
    name: 'Kekuatan Iofi',
    canUse(engine, ownerIdx) {
      const p = engine.state.players[ownerIdx];
      const cheerWeight = engine._stageHolomems(p).reduce((s, h) => s + (h.cheers || []).reduce(
        (cs, ch) => cs + (engine.effects?.cheerCountMultiplier ? (engine.effects.cheerCountMultiplier(h, ownerIdx, ch) || 1) : 1),
        0,
      ), 0);
      return cheerWeight >= 2;
    },
    aiSkip(engine, ownerIdx) {
      const p = engine.state.players[ownerIdx];
      const cheerCount = engine._stageHolomems(p).reduce((s, h) => s + h.cheers.length, 0);
      return cheerCount < 2 || !p.deck.some((c) => c.kind === 'holomen' && (c.tags || []).includes('ID1期生'));
    },
    *run(ctx) {
      const paid = yield* ctx.payCost({
        type: 'stageCheer',
        count: 2,
        ability: false,
        title: 'コスト: アーカイブするステージのエールを選択',
      });
      if (!paid.paid) return;
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', tag: 'ID1期生' },
        count: 2,
        title: '手札に加える#ID1期生ホロメンを選択',
      });
    },
  },
};
