/**
 * 雪花ラミィ (hBP09-077) ホロメン・黄・Debut (HP: 130)
 * コラボエフェクト「カジュアルラミィ」:
 *   サイコロを1回振る。6なら、このターンの間、このホロメンのアーツ+20。
 *   1なら、このホロメンをお休みさせる。
 */
export default {
  number: 'hBP09-077',

  collabEffect: {
    name: 'カジュアルラミィ',
    *run(ctx) {
      yield* ctx.rollDiceFlow({
        count: 1,
        branches: [
          {
            test: (v) => v === 6,
            *run(c) {
              yield* c.addTurnBuff({
                select: 'self',
                kind: 'artsPlus',
                amount: 20,
                description: 'カジュアルラミィ（アーツ+20）',
              });
            },
          },
          {
            test: (v) => v === 1,
            run(c) {
              if (c.sourceHolomem) {
                c.sourceHolomem.rested = true;
                c.log(`${c.sourceHolomem.stack[0].name} はお休みになった`);
              }
            },
          },
        ],
      });
    },
  },

  ai: {
    roleTags: ['finisher'],
    synergyWith: { names: ['雪花ラミィ'], tags: ['ラミィのお酒', '5期生'] },
  },
};
