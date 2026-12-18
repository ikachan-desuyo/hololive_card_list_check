/** 星街すいせい (hBP01-076) 青・Debut */
export default {
  number: 'hBP01-076',
  arts: {
    'スターの原石': {
      *run(ctx) {
        yield* ctx.dealSpecialDamageTo({
          target: { zone: 'back' },
          amount: 10,
          noLifeOnDown: true,
          title: '特殊ダメージ10を与える相手のバックホロメンを選択',
        });
      },
    },
  },
};
