/** IRyS (hBP01-031) 白・2nd */
export default {
  number: 'hBP01-031',
  ai: { roleTags: ['search'], synergyWith: { tags: ['Promise'] } },
  collabEffect: {
    name: '希望の庭園',
    *run(ctx) {
      yield* ctx.lookHoloPowerAndPick({
        min: 1,
        max: 1,
        reveal: true,
        shuffle: false,
        title: 'ホロパワーから手札に加えるカードを選択',
      });
      // 「そして」: ホロパワーが0枚でもデッキ上1枚をホロパワーに置く
      ctx.millToHoloPower(1);
    },
  },
  arts: {
    '約束の力': {
      dmgBonus(ctx) {
        return ctx.holomems('self', { tag: 'Promise' }).length * 20;
      },
    },
  },
};
