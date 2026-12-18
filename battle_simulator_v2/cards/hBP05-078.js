/** 晩酌配信 (hBP05-078) サポート・イベント・LIMITED */
export default {
  number: 'hBP05-078',
  ai: { roleTags: ['search'], synergyWith: { tags: ['お酒'] } },
  support: {
    canUse: (ctx) => ctx.player.hand.length - 1 <= 6 && ctx.player.deck.length > 0,
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 4,
        max: 4,
        upTo: true,
        match: { kind: 'holomen', tag: 'お酒' },
        dest: 'hand',
        rest: 'bottom',
        orderRest: true,
        title: '手札に加える #お酒 のホロメンを選択（好きな枚数）',
      });
    },
  },
};
