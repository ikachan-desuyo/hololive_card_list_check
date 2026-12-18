/** 白銀ノエル (hBP05-011) 白・1st */
export default {
  number: 'hBP05-011',
  ai: { roleTags: ['finisher'], synergyWith: { tags: ['3期生'] } },
  bloomEffect: {
    name: 'みんなが居てくれて',
    *run(ctx) {
      yield* ctx.addTurnBuff({
        target: { tag: '3期生', zone: ['center', 'collab'] },
        select: 'all',
        kind: 'artsPlus',
        amount: 10,
        description: 'このターン、#3期生のセンター/コラボのアーツ+10',
      });
    },
  },
  arts: {
    '団長幸せだよ': {
      dmgBonus: (ctx) => new Set(ctx.findHolomems('self', { tag: '3期生' }).map((e) => e.top.name)).size * 10,
    },
  },
};
