/** 天音かなた (hBP01-013) 白・1st */
export default {
  number: 'hBP01-013',
  bloomEffect: {
    name: '天使のお仕事',
    *run(ctx) {
      yield* ctx.dealSpecialDamageTo({ target: { zone: 'center' }, select: 'unique', amount: 30, noLifeOnDown: true });
    },
  },
};
