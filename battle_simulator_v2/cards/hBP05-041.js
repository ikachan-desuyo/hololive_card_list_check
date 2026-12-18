/** 猫又おかゆ (hBP05-041) 青・Debut */
export default {
  number: 'hBP05-041',
  ai: { roleTags: ['removal'] },
  arts: {
    'ぐるぐる～': {
      *run(ctx) {
        yield* ctx.dealSpecialDamageTo({ target: { zone: 'center' }, side: 'opp', amount: 10, select: 'unique' });
      },
    },
  },
};
