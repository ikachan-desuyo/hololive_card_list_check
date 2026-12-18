/** アキ・ローゼンタール Buzz 1st（hBP10-037） */
export default {
  number: 'hBP10-037',
  // ギフト: 備えは万全 ([バックポジション限定] 〈アキ・ローゼンタール〉3人以上なら相手パフォ中ライフ免疫)
  triggers: {
    onPerformanceStepStart(ctx) {
      if (!ctx.inSourceZone('back')) return;
      if (ctx.state.turnPlayer === ctx.playerIdx) return;
      if (ctx.findHolomems('self', { name: 'アキ・ローゼンタール' }).length < 3) return;
      ctx.addTurnModifier({
        duration: 'oppPerformance',
        kind: 'lifeImmuneOpponentAbility',
        ownerIdx: ctx.playerIdx,
        description: '備えは万全（相手の能力でライフが減らない）',
      });
    },
  },
  arts: {
    '全ロス回避': {
      *run(ctx) {
        yield* ctx.recoverArchiveToHand({
          match: { name: 'アキ・ローゼンタール' },
          count: 1,
          optional: false,
        });
      },
    },
  },
  ai: { roleTags: ['wall', 'recycle'], synergyWith: { names: ['アキ・ローゼンタール'] } },
};
