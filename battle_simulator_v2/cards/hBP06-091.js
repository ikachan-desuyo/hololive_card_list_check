/** ホロライブ1期生 (hBP06-091) サポート・イベント・LIMITED */
export default {
  number: 'hBP06-091',
  ai: { roleTags: ['search'], synergyWith: { tags: ['1期生'] } },
  support: {
    canUse: (ctx) => ctx.player.hand.length - 1 <= 6 && ctx.player.deck.length > 0,
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 4,
        max: 4,
        upTo: true,
        match: { kind: 'holomen', tag: '1期生' },
        dest: 'hand',
        rest: 'bottom',
        orderRest: true,
        title: '手札に加える #1期生 のホロメンを選択（好きな枚数）',
      });
    },
  },
};
