/** Promise (hBP01-113) サポート・イベント・LIMITED */
export default {
  number: 'hBP01-113',
  ai: {
    roleTags: ['search', 'draw'],
    synergyWith: { tags: ['Promise'] },
    supportValue({ player }) {
      if (player.hand.length - 1 > 6) return 0;
      const hasPromiseInDeck = player.deck.some(
        (c) => c.kind === 'holomen' && (c.tags || []).includes('Promise'));
      return hasPromiseInDeck ? 26 : 8;
    },
  },
  support: {
    canUse(ctx) { return ctx.player.hand.filter((c) => c !== ctx.sourceCard).length <= 6 && ctx.player.deck.length > 0; },
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 4,
        max: 4,
        upTo: true,
        match: { kind: 'holomen', tag: 'Promise' },
        dest: 'hand',
        rest: 'bottom',
        orderRest: true,
        title: '手札に加える #Promise のホロメンを選択（好きな枚数）',
      });
    },
  },
};
