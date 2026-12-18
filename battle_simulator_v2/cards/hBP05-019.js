/** アイラニ・イオフィフティーン (hBP05-019) 緑・Debut */
export default {
  number: 'hBP05-019',
  ai: { roleTags: ['wall'], synergyWith: { tags: ['ID1期生'] } },
  collabEffect: {
    name: 'イオフィとおでかけ',
    *run(ctx) {
      const paid = yield* ctx.payCost({
        type: 'selfCheer',
        count: 1,
        optional: true,
        title: 'コスト: アーカイブするエールを選択（任意）',
      });
      if (!paid.paid) return;
      yield* ctx.healHolomems({
        target: { tag: 'ID1期生' },
        amount: 30,
        count: 1,
        title: 'HP30回復する #ID1期生 のホロメンを選択',
      });
    },
  },
};
