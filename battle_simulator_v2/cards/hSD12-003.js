/** シオリ・ノヴェラ (hSD12-003) 青・Debut・HP130 */
export default {
  number: 'hSD12-003',
  collabEffect: {
    name: 'パレ・モンローズのお話をお聞きになったことは？',
    *run(ctx) {
      yield* ctx.dealSpecialDamageTo({ target: { zone: 'back' }, amount: 10, title: '特殊ダメージ10を与える相手のバックホロメンを選択' });
    },
  },
};
