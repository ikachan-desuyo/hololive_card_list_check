/** Advent (hBP04-096) サポート・イベント・LIMITED */
export default {
  number: 'hBP04-096',
  ai: { roleTags: ['search'], synergyWith: { tags: ['Advent'] } },
  support: {
    canUse: (ctx) => ctx.player.hand.filter((c) => c !== ctx.sourceCard).length <= 6 && ctx.player.deck.length > 0,
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 4,
        max: 4,
        upTo: true,
        match: { kind: 'holomen', tag: 'Advent' },
        dest: 'hand',
        rest: 'bottom',
        orderRest: true,
        title: '手札に加える #Advent のホロメンを選択（好きな枚数）',
      });
    },
  },
};
