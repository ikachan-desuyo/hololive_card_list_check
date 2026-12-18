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
    *run(ctx) {
      yield* ctx.dealSpecialDamageTo({ side: 'opp', amount: 10, title: '特殊ダメージ10を与える相手のホロメンを選択' });
    },
  },
  spOshiSkill: {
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
