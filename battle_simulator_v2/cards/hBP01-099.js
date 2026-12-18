/** 宝鐘マリン (hBP01-099) 無色・Spot */
export default {
  number: 'hBP01-099',
  ai: { roleTags: ['disrupt'] },
  collabEffect: {
    name: 'それは「エジンバラ城」',
    *run(ctx) {
      yield* ctx.rollDiceFlow({
        optional: true,
        title: 'サイコロを1回振りますか？（奇数なら相手のセンターとバックを交代）',
        branches: [{
          test: (v) => v % 2 === 1,
          *run(c) {
            yield* c.swapStage('opp', { zone: 'center' }, { zone: 'back' }, {
              title: '相手のセンターと交代させるバックホロメンを選択',
            });
          },
        }],
      });
    },
  },
};
