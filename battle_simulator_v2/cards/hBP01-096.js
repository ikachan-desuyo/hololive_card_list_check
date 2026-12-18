/** 兎田ぺこら (hBP01-096) 無色・Spot */
export default {
  number: 'hBP01-096',
  ai: { roleTags: ['search'] },
  collabEffect: {
    name: 'それは「冒険」',
    *run(ctx) {
      yield* ctx.rollDiceFlow({
        optional: true,
        title: 'サイコロを1回振りますか？（偶数でBuzzホロメンをサーチ）',
        branches: [{
          test: (v) => v % 2 === 0,
          *run(c) {
            yield* c.searchDeckToHand({
              match: { kind: 'holomen', buzz: true },
              title: '手札に加えるBuzzホロメンを選択',
            });
          },
        }],
      });
    },
  },
};
