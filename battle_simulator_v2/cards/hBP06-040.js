/** ハコス・ベールズ (hBP06-040) 赤・Debut */
export default {
  number: 'hBP06-040',
  ai: { roleTags: ['removal'] },
  arts: {
    'You can do it!': {
      *run(ctx) {
        yield* ctx.rollDiceFlow({
          count: 1,
          branches: [{
            test: (v) => v % 2 === 1,
            *run(c) { yield* c.dealSpecialDamageTo({ target: { zone: ['center', 'collab'] }, side: 'opp', amount: 10, select: 'all' }); },
          }],
        });
      },
    },
  },
};
