/** 月と兎の物語 (hBP01-109) サポート・イベント・LIMITED */
export default {
  number: 'hBP01-109',
  ai: {
    roleTags: ['search', 'draw'],
    synergyWith: { names: ['兎田ぺこら', 'ムーナ・ホシノヴァ'] },
    supportValue({ engine, player }) {
      if (player.hand.length - 1 > 6) return 0;
      const hits = player.deck.filter((c) => c.kind === 'holomen'
        && (engine._nameIs(c, '兎田ぺこら') || engine._nameIs(c, 'ムーナ・ホシノヴァ'))).length;
      return hits > 0 ? Math.min(28, 12 + hits) : 4;
    },
  },
  support: {
    canUse(ctx) { return ctx.player.hand.filter((c) => c !== ctx.sourceCard).length <= 6 && ctx.player.deck.length > 0; },
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 4,
        max: 4,
        upTo: true,
        match: { kind: 'holomen', name: ['兎田ぺこら', 'ムーナ・ホシノヴァ'] },
        dest: 'hand',
        rest: 'bottom',
        orderRest: true,
        title: '手札に加える〈兎田ぺこら〉/〈ムーナ・ホシノヴァ〉を選択（任意）',
      });
    },
  },
};
