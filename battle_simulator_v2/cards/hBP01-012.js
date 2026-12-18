/** 天音かなた 1st (hBP01-012) 白・1st */
export default {
  number: 'hBP01-012',
  ai: { roleTags: ['search'] },
  bloomEffect: {
    name: 'アイドルかなたそを',
    *run(ctx) {
      yield* ctx.rollDiceFlow({
        optional: true,
        title: 'ブルームエフェクト「アイドルかなたそを」: サイコロを1回振りますか？',
        branches: [{
          test: (v) => v <= 3,
          *run(c) {
            yield* c.searchDeckToAttach({
              match: { supportType: 'マスコット' },
              title: '公開してホロメンに付けるマスコットを選択',
            });
          },
        }],
      });
    },
  },
};
