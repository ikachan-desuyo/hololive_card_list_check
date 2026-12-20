/** 猫又おかゆ (hBP05-004) 推しホロメン */
export default {
  number: 'hBP05-004',
  ai: { roleTags: ['removal', 'disrupt', 'draw'], synergyWith: { names: ['猫又おかゆ'] } },
  oshiSkill: {
    canUse(engine, ownerIdx) {
      const p = engine.state.players[ownerIdx];
      const opp = engine.state.players[1 - ownerIdx];
      return !!(p.center && engine._nameIs(p.center.stack[0], '猫又おかゆ') && engine._stageHolomems(opp).length > 0);
    },
    ai: {
      value({ engine, opp, player }) {
        const canKo = engine._stageHolomems(opp).some((h) => engine.effectiveHp(h) - h.damage <= 10);
        if (canKo) return 55;
        if (!player.usedSpOshiSkillThisGame && player.holoPower.length < 4) return -10;
        return 18;
      },
    },
    *run(ctx) {
      yield* ctx.dealSpecialDamageTo({ side: 'opp', amount: 10, title: '特殊ダメージ10を与える相手のホロメンを選択' });
    },
  },
  spOshiSkill: {
    aiSkip(engine, idx) {
      const p = engine.state.players[idx];
      const opp = engine.state.players[1 - idx];
      const canSwap = !!opp.center && (opp.back || []).some((h) => h && h.damage > 0);
      const canDraw = !!p.center && engine._nameIs(p.center.stack[0], '猫又おかゆ') && p.deck.length > 0;
      return !canSwap && !canDraw;
    },
    ai: {
      value({ engine, player, opp }) {
        const canSwap = !!opp.center && (opp.back || []).some((h) => h && h.damage > 0);
        const canDraw = !!player.center && engine._nameIs(player.center.stack[0], '猫又おかゆ') && player.deck.length > 0;
        if (!canSwap && !canDraw) return -10;
        return (canDraw ? 34 : 0) + (canSwap ? 16 : 0);
      },
    },
    *run(ctx) {
      if (ctx.opponent.center && ctx.findHolomems('opp', { zone: 'back', damaged: true }).length > 0) {
        if (yield ctx.confirm('相手のセンターとHPが減っているバック1人を交代させますか？', '交代する', '交代しない')) {
          yield* ctx.swapStage('opp', { zone: 'center' }, { zone: 'back', damaged: true });
        }
      }
      if (ctx.player.center && ctx.nameIs(ctx.player.center.stack[0], '猫又おかゆ')) ctx.draw(3);
    },
  },
};
