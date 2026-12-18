/** アキ・ローゼンタール (hBP01-033) 緑・Debut */
export default {
  number: 'hBP01-033',
  collabEffect: {
    name: 'ヒーリングランウェイ',
    *run(ctx) {
      yield* ctx.rollDiceFlow({
        optional: true,
        title: 'サイコロを1回振りますか？（奇数で緑ホロメン1人をHP20回復）',
        branches: [{
          test: (v) => v % 2 === 1,
          *run(c) {
            if (c.holomems('self', { color: '緑' }).length === 0) return;
            const target = yield c.chooseHolomem({
              side: 'self',
              filter: (e) => c.engine._hasColor(e.holomem, '緑'),
              title: 'HP20回復する緑ホロメンを選択',
            });
            if (target) c.heal(target.holomem, 20);
          },
        }],
      });
    },
  },
};
