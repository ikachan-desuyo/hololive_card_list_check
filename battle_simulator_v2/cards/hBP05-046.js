/** 雪花ラミィ (hBP05-046) 青・1st */
export default {
  number: 'hBP05-046',
  ai: { roleTags: ['search', 'removal'], synergyWith: { names: ['雪民'], tags: ['5期生'] } },
  bloomEffect: {
    name: 'ラミィちゃんしか～？',
    *run(ctx) {
      yield* ctx.searchDeckToHand({ match: { name: '雪民' }, count: 1, title: '手札に加える〈雪民〉を選択（任意）' });
    },
  },
  arts: {
    '愛せな～い！': {
      *run(ctx) {
        if (ctx.findHolomems('self', { level: '2nd', tag: '5期生' }).length === 0) return;
        yield* ctx.dealSpecialDamageTo({ side: 'opp', amount: 20 });
      },
    },
  },
};
