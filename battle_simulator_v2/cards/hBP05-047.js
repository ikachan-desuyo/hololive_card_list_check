/** こぼ・かなえる (hBP05-047) 青・Debut */
export default {
  number: 'hBP05-047',
  ai: { roleTags: ['removal'] },
  arts: {
    'アットユアサービス！': {
      *run(ctx) {
        yield* ctx.dealSpecialDamageTo({ target: { zone: 'back' }, side: 'opp', amount: 10 });
      },
    },
  },
};
