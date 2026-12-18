/** こぼ・かなえる (hBP01-085) 青・1st */
export default {
  number: 'hBP01-085',
  ai: { roleTags: ['removal'] },
  arts: {
    'レインドロップス': {
      *run(ctx) {
        const backs = ctx.holomems('opp', { zone: 'back' });
        if (backs.length <= 3) {
          for (const target of backs) yield* ctx.dealSpecialDamage(target, 10, { noLifeOnDown: true });
          return;
        }
        yield* ctx.dealSpecialDamageTo({
          target: { zone: 'back' },
          count: 3,
          amount: 10,
          noLifeOnDown: true,
          title: '特殊ダメージ10を与える相手のバックホロメンを選択',
        });
      },
    },
  },
};
