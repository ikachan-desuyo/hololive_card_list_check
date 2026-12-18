/** 兎田ぺこら 2nd（hBP10-017） */
export default {
  number: 'hBP10-017',
  collabEffect: {
    name: '汚くてもなんでも勝つ！',
    *run(ctx) {
      ctx.addTurnModifier({
        kind: 'spOshiCostOverride',
        ownerIdx: ctx.playerIdx,
        match: (skill) => !!skill?.text?.includes('幸運兎') || skill?.name === '幸運兎',
        cost: 1,
        description: '汚くてもなんでも勝つ！（幸運兎: -3→-1）',
      });
    },
  },
  arts: {
    'ぺこちゃん、壊れちゃうよ～': {
      *run(ctx) {
        const vals = yield* ctx.rollDiceMany(3);
        const sum = vals.reduce((a, b) => a + b, 0);
        if (sum >= 15) ctx.drawUntil(7);
      },
    },
  },
  ai: { roleTags: ['finisher', 'draw'], synergyWith: { names: ['兎田ぺこら'] } },
};
