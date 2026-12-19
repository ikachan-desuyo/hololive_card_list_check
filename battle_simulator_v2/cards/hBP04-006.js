/** 大空スバル (hBP04-006) 推しホロメン */
export default {
  number: 'hBP04-006',
  ai: { roleTags: ['wall', 'finisher'], synergyWith: { names: ['大空スバル'] } },
  onDamageOshiSkill: {
    cost: 2,
    sp: false,
    title: '推しスキル「メンタル！ フィジカル！ パッション！」: 受けるダメージ-30しますか？',
    canUse: (engine, defIdx, target) => engine.state.turnPlayer !== defIdx
      && engine._nameIs(target.stack[0], '大空スバル'),
    reduce: () => 30,
  },
  spOshiSkill: {
    canUse: (engine, ownerIdx) => engine.state.players[ownerIdx].life.length <= 3,
    aiSkip(engine, idx) {
      const c = engine.state.players[idx].center;
      return !c || c.rested || !engine._nameIs(c.stack[0], '大空スバル') || !(c.stack[0].arts || []).some((a) => engine._canPayCheers(c.cheers, a.cost));
    },
    *run(ctx) {
      const center = ctx.player.center;
      if (!center || !ctx.nameIs(center.stack[0], '大空スバル')) return;
      yield* ctx.addTurnBuff({
        target: { only: center },
        select: 'all',
        kind: 'artsPlus',
        amount: 100,
        description: 'このターン、センターの〈大空スバル〉のアーツ+100',
      });
    },
  },
};
