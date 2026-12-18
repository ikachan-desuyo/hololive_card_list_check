/** 星街すいせい (hSD17-007) 青・1st・HP130 */
export default {
  number: 'hSD17-007',
  bloomEffect: {
    name: 'Message for You -すいせい-',
    zone: ['back'],
    *run(ctx) {
      if (!ctx.inSourceZone('back')) return;
      yield* ctx.dealSpecialDamageTo({ target: { zone: 'back' }, amount: 10, title: '特殊ダメージ10を与える相手のバックホロメンを選択' });
    },
  },
};
