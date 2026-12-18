/** 火威青 (hSD05-012) 青・Debut・HP70 */
export default {
  number: 'hSD05-012',
  collabEffect: {
    name: 'ドーンッ！',
    *run(ctx) {
      yield* ctx.dealSpecialDamageTo({ target: { zone: ['center', 'back'] }, amount: 10, title: '特殊ダメージ10を与える相手のセンターかバックのホロメンを選択' });
    },
  },
};
