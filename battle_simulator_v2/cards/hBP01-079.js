/** 星街すいせい (hBP01-079) 青・1st */
export default {
  number: 'hBP01-079',
  ai: { roleTags: ['removal'] },
  bloomEffect: {
    name: 'あっと驚かせるから見逃さないでね！',
    *run(ctx) {
      yield* ctx.dealSpecialDamageTo({
        target: { zone: 'back' },
        amount: 20,
        noLifeOnDown: true,
        title: '特殊ダメージ20を与える相手のバックホロメンを選択',
      });
    },
  },
};
