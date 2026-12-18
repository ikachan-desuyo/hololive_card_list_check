/** さくらみこ (hBP03-028) 赤・1st */
export default {
  number: 'hBP03-028',
  ai: { roleTags: ['removal'] },
  arts: {
    'みこぴー！(｀・ω・´)🌸': {
      *run(ctx) {
        yield* ctx.rollDiceFlow({
          optional: true,
          title: 'サイコロを1回振りますか？（2/4/6: センターに特殊20、3/5: センターとコラボに特殊20）',
          branches: [
            {
              test: (v) => v === 2 || v === 4 || v === 6,
              *run(c) {
                yield* c.dealSpecialDamageTo({ target: { zone: 'center' }, select: 'unique', amount: 20 });
              },
            },
            {
              test: (v) => v === 3 || v === 5,
              *run(c) {
                yield* c.dealSpecialDamageTo({ target: { zone: 'center' }, select: 'unique', amount: 20 });
                yield* c.dealSpecialDamageTo({ target: { zone: 'collab' }, select: 'unique', amount: 20 });
              },
            },
          ],
        });
      },
    },
  },
};
