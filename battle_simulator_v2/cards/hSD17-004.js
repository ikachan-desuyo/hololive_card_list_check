/** 星街すいせい (hSD17-004) 青・Debut・HP80 */
export default {
  number: 'hSD17-004',
  collabEffect: {
    name: 'ファーストスター',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      yield* ctx.dealSpecialDamageTo({ target: { zone: 'back' }, amount: 20, title: '特殊ダメージ20を与える相手のバックホロメンを選択' });
    },
  },
};
