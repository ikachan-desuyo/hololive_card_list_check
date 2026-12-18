/** アユンダ・リス（推し / hBP10-002） */
export default {
  number: 'hBP10-002',
  oshiStageSkill: {
    // クールなアユンダ: [ターン1] センター〈アユンダ・リス〉なら追加エールステップ
    extraCheerStep: {
      canTrigger: (eng, idx) => !!eng.state.players[idx].center
        && eng._nameIs(eng.state.players[idx].center.stack[0], 'アユンダ・リス'),
    },
  },
  oshiSkill: {
    cost: 5,
    *run(ctx) {
      if (ctx.player.center) {
        yield* ctx.sendCheerFromArchive({
          match: { kind: 'cheer', color: ['緑', '青', '黄'] },
          target: { zone: 'center' },
          all: true,
          singleTarget: true,
        });
      }
      const totalCheers = ctx.holomems('self')
        .reduce((s, e) => s + ctx.engine._cheerCountValue(e.holomem, ctx.playerIdx), 0);
      if (totalCheers >= 10) {
        yield* ctx.buffHolomems({
          target: { name: 'アユンダ・リス' },
          select: 'all',
          kind: 'artsPlus',
          amount: 50,
          description: '天真爛漫なリス（アーツ+50）',
        });
      }
    },
  },
  ai: {
    roleTags: ['ramp', 'finisher'],
    synergyWith: { names: ['アユンダ・リス'], tags: ['ID1期生'] },
  },
};
