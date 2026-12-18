/** ねぽらぼ (hBP04-092) サポート・イベント・LIMITED */
export default {
  number: 'hBP04-092',
  ai: { roleTags: ['search'], synergyWith: { tags: ['5期生'] } },
  support: {
    canUse: (ctx) => ctx.player.hand.filter((c) => c !== ctx.sourceCard).length <= 6 && ctx.player.deck.length > 0,
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 4,
        max: 4,
        upTo: true,
        match: { kind: 'holomen', tag: '5期生' },
        dest: 'hand',
        rest: 'bottom',
        orderRest: true,
        title: '手札に加える #5期生 のホロメンを選択（好きな枚数）',
      });
    },
  },
};
