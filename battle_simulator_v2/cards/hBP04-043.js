/** 雪花ラミィ (hBP04-043) 青・Debut */
export default {
  number: 'hBP04-043',
  ai: { roleTags: ['removal'] },
  arts: {
    'こんらみ～': {
      *run(ctx) {
        yield* ctx.dealSpecialDamageTo({ side: 'opp', amount: 10, noLifeOnDown: true });
      },
    },
  },
};
