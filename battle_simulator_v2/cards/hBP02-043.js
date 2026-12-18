/** 紫咲シオン (hBP02-043) 紫・Debut */
export default {
  number: 'hBP02-043',
  ai: { roleTags: ['search'], synergyWith: { tags: ['魔法'] } },
  collabEffect: {
    name: '魔法見せてあげる',
    *run(ctx) {
      yield* ctx.rollDiceFlow({
        optional: true,
        title: 'サイコロを1回振りますか？',
        branches: [{
          test: (v) => v >= 4,
          *run(c) {
            yield* c.searchDeckToHand({
              match: { tag: '魔法' },
              title: 'デッキから手札に加える #魔法 を持つカードを選択',
            });
          },
        }],
      });
    },
  },
};
