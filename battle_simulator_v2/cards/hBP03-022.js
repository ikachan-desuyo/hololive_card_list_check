/** アキ・ローゼンタール (hBP03-022) 緑・1st・Buzz */
export default {
  number: 'hBP03-022',
  ai: { roleTags: ['wall'], synergyWith: { names: ['アキ・ローゼンタール'] } },
  triggers: {
    *onPerformanceStepStart(ctx) {
      if (ctx.state.turnPlayer === ctx.playerIdx) return;
      if (!ctx.inSourceZone('center', 'collab')) return;
      if (ctx.state.modifiers.some((m) => m.kind === 'lifeImmuneOpponentAbility' && m.ownerIdx === ctx.playerIdx)) return;
      if (!(yield ctx.confirm('「異国の世界の姿」: このターンの間、自分のライフは相手の能力で減らなくしますか？'))) return;
      ctx.addTurnModifier({
        kind: 'lifeImmuneOpponentAbility',
        ownerIdx: ctx.playerIdx,
        description: 'このターン、自分のライフは相手の能力で減らない',
      });
      ctx.log('アキ・ローゼンタール「異国の世界の姿」: このターン、自分のライフは相手の能力で減らない');
    },
  },
  arts: {
    '情熱のベリーダンサー': {
      *run(ctx) {
        if (!ctx.player.oshi || !ctx.nameIs(ctx.player.oshi, 'アキ・ローゼンタール')) return;
        yield* ctx.healTargets({
          target: { hasAttachment: { supportType: 'ツール' } },
          select: 'all',
          amount: 10,
        });
      },
    },
  },
};
