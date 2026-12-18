/** ハコス・ベールズ (hBP06-043) 赤・1st */
export default {
  number: 'hBP06-043',
  ai: { roleTags: ['removal'], synergyWith: { tags: ['Promise'] } },
  collabEffect: {
    name: 'Once a Peasant,',
    *run(ctx) {
      const paid = yield* ctx.payCost({
        type: 'hand',
        match: { kind: 'holomen', tag: 'Promise' },
        count: 1,
        optional: true,
        title: '手札の#Promiseホロメン1枚をアーカイブして特殊ダメージ30を与えますか？',
      });
      if (!paid.paid) return;
      yield* ctx.dealSpecialDamageTo({
        target: { zone: ['center', 'collab'] },
        side: 'opp',
        amount: 30,
        title: '特殊ダメージ30を与える相手ホロメンを選択（センターかコラボ）',
      });
    },
  },
};
