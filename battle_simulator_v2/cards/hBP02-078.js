/** かなた建設 (hBP02-078) サポート・イベント・LIMITED */
export default {
  number: 'hBP02-078',
  ai: {
    roleTags: ['search', 'draw'],
    synergyWith: { names: ['天音かなた', 'AZKi', '沙花叉クロヱ'] },
    supportValue({ engine, player }) {
      if (player.hand.length - 1 > 6) return 0;
      const hits = player.deck.filter((c) => c.kind === 'holomen'
        && ['天音かなた', 'AZKi', '沙花叉クロヱ'].some((n) => engine._nameIs(c, n))).length;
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
        match: { kind: 'holomen', name: ['天音かなた', 'AZKi', '沙花叉クロヱ'] },
        dest: 'hand',
        rest: 'bottom',
        orderRest: true,
        title: '手札に加える〈天音かなた〉〈AZKi〉〈沙花叉クロヱ〉を選択（任意・好きな枚数）',
      });
    },
  },
};
