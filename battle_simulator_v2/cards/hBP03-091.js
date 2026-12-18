/** ホロライブインドネシア1期生 (hBP03-091) サポート・イベント・LIMITED */
export default {
  number: 'hBP03-091',
  ai: {
    roleTags: ['search', 'draw'],
    synergyWith: { tags: ['ID1期生'] },
    supportValue({ engine, player }) {
      const hasId = engine._stageHolomems(player).some((h) => (h.stack[0].tags || []).includes('ID1期生'));
      return hasId ? 26 : 14;
    },
  },
  support: {
    canUse(ctx) { return ctx.player.hand.filter((c) => c !== ctx.sourceCard).length <= 6 && ctx.player.deck.length > 0; },
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 4,
        max: 4,
        upTo: true,
        match: { kind: 'holomen', tag: 'ID1期生' },
        dest: 'hand',
        rest: 'bottom',
        orderRest: true,
        title: '手札に加える #ID1期生 ホロメンを選択（任意・好きな枚数）',
      });
    },
  },
};
