/** ムーナ・ホシノヴァ (hBP06-050) 青・1st */
export default {
  number: 'hBP06-050',
  ai: { roleTags: ['removal'] },
  arts: {
    '2 Sides of The Moon': {
      *run(ctx) {
        yield* ctx.dealSpecialDamageTo({
          target: { zone: 'back' },
          side: 'opp',
          amount: 10,
          title: '特殊ダメージ10を与える相手のバックホロメンを選択',
        });
      },
    },
  },
};
