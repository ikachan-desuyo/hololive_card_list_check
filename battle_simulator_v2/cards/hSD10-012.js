/** FLOW GLOW (hSD10-012) サポート・イベント・LIMITED */
export default {
  number: 'hSD10-012',
  ai: {
    roleTags: ['search', 'draw'],
    supportValue({ engine, player }) {
      const hasFG = engine._stageHolomems(player).some((h) => {
        const tags = h.stack[0].tags || [];
        return tags.includes('FLOW') && tags.includes('GLOW');
      });
      return hasFG ? 26 : 14;
    },
  },
  support: {
    canUse: (ctx) => ctx.player.hand.filter((c) => c !== ctx.sourceCard).length <= 6 && ctx.player.deck.length > 0,
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 4, min: 0, max: 4, upTo: true,
        match: { kind: 'holomen', allTags: ['FLOW', 'GLOW'] },
        dest: 'hand', rest: 'bottom', orderRest: true,
        title: '手札に加える #FLOW GLOW ホロメンを選択（任意・好きな枚数）',
      });
    },
  },
};
