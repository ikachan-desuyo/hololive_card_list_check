/** ラオーラ・パンテーラ (hBP04-018) 白・1st */
export default {
  number: 'hBP04-018',
  ai: { roleTags: ['finisher'], synergyWith: { tags: ['絵'] } },
  bloomEffect: {
    name: '神眼の描き手',
    *run(ctx) {
      yield* ctx.addTurnBuff({
        target: { tag: '絵' },
        select: 'choose',
        kind: 'artsPlus',
        amount: 20,
        title: 'このターン アーツ+20 する #絵 を持つホロメンを選択',
      });
    },
  },
};
