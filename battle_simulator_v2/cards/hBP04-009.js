/** 博衣こより (hBP04-009) 白・Debut */
export default {
  number: 'hBP04-009',
  ai: { roleTags: ['search'], synergyWith: { tags: ['秘密結社holoX', 'こよラボ'] } },
  arts: {
    '終わりなき輪廻に迷いし子らよ': {
      *run(ctx) {
        yield* ctx.lookTopDeckAndPick({
          count: 3,
          min: 0,
          max: 1,
          upTo: true,
          match: {
            anyOf: [
              { kind: 'holomen', level: 'Debut', tag: '秘密結社holoX' },
              { kind: 'support', tag: 'こよラボ' },
            ],
          },
          dest: 'hand',
          rest: 'bottom',
          orderRest: true,
          title: '手札に加えるカードを選択（#秘密結社holoXのDebutホロメン か #こよラボのサポート）',
        });
      },
    },
  },
};
