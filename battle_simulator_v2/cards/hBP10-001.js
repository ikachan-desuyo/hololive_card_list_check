/** 獅白ぼたん（推し / hBP10-001） */
export default {
  number: 'hBP10-001',
  oshiStageSkill: {
    // ゲージ溜め: 自分の〈獅白ぼたん〉が3回目のアーツ使用時1ドロー / 4回目のアーツ+30
    onArtsNth(ctx, { count, sourceHolomem }) {
      if (count === 3 && ctx.nameIs(sourceHolomem?.stack?.[0], '獅白ぼたん')) {
        ctx.draw(1);
      }
    },
    artsPlus(holomem, eng, idx) {
      const p = eng.state.players[idx];
      return p.artsUsedCountThisTurn === 4 && eng._nameIs(holomem.stack[0], '獅白ぼたん') ? 30 : 0;
    },
  },
  onDamageDealtOshiSkills: [{
    cost: 3,
    title: 'ダウンボーナス（ホロパワー-3）',
    canUse(eng, idx, info) {
      const p = eng.state.players[idx];
      return p.artsUsedCountThisTurn === 4
        && (info?.downed?.length || 0) > 0
        && eng._nameIs(info?.sourceHolomem?.stack?.[0], '獅白ぼたん');
    },
    *run(ctx) {
      if (ctx.player.life.length >= 2) ctx.draw(3);
      else if (ctx.player.life.length === 1) ctx.reduceOpponentLife(1);
    },
  }],
  ai: {
    roleTags: ['draw', 'finisher'],
    synergyWith: { names: ['獅白ぼたん'], tags: ['5期生'] },
  },
};
