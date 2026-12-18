/** 風真いろは (hSD06-002) 緑・Debut・HP80 */
export default {
  number: 'hSD06-002',
  collabEffect: {
    name: 'のっと！ﾆﾝﾆﾝ！！',
    *run(ctx) {
      yield* ctx.healTargets({ amount: 10, count: 1, title: 'HP10回復する自分のホロメン1人を選択' });
    },
  },
};
