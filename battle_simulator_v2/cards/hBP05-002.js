/** アイラニ・イオフィフティーン (hBP05-002) 推しホロメン */
export default {
  number: 'hBP05-002',
  ai: { roleTags: ['ramp', 'search'], synergyWith: { tags: ['ID1期生'] } },
  onDamageOshiSkill: {
    cost: 1,
    title: '推しスキル「IOFORIA~!」: エール1枚を他の#ID1期生に付け替えますか？',
    canUse: (engine, defIdx, target) => engine.state.turnPlayer !== defIdx
      && (target.stack[0].tags || []).includes('ID1期生'),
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
    aiSkip(engine, ownerIdx) {
      const p = engine.state.players[ownerIdx];
      const cheerCount = engine._stageHolomems(p).reduce((s, h) => s + h.cheers.length, 0);
      return cheerCount < 2 || p.deck.length === 0;
    },
    ai: {
      value({ engine, player }) {
        const cheerCount = engine._stageHolomems(player).reduce((s, h) => s + h.cheers.length, 0);
        if (cheerCount < 2 || player.deck.length === 0) return -10;
        return cheerCount >= 4 && player.hand.length <= 3 ? 26 : -8;
      },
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
