/** さくらみこ (hBP03-026) 赤・Debut */
export default {
  number: 'hBP03-026',
  ai: { roleTags: ['draw', 'removal'] },
  collabEffect: {
    name: '君と待ち合わせ',
    *run(ctx) {
      yield* ctx.rollDiceFlow({
        optional: true,
        title: 'サイコロを1回振りますか？',
        branches: [
          { test: (v) => v === 3 || v === 5, run: (c) => c.draw(1) },
          {
            test: (v) => v >= 2,
            *run(c) {
              yield* c.dealSpecialDamageTo({ target: { zone: 'center' }, select: 'unique', amount: 10 });
            },
          },
        ],
      });
    },
  },
};
