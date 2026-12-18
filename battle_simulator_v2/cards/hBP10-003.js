/** アキ・ローゼンタール（推し / hBP10-003） */
export default {
  number: 'hBP10-003',
  oshiSkill: {
    cost: 2,
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { supportType: 'ツール', tag: '恐竜' },
        count: 2,
        upTo: true,
        distinctBy: 'name',
      });
    },
  },
  spOshiSkill: {
    cost: 3,
    canUse: () => true,
    *run(ctx) {
      const c = ctx.player.center;
      if (!c || !ctx.isBloomLevel(c, '2nd') || !ctx.nameIs(c.stack[0], 'アキ・ローゼンタール')) return;
      yield* ctx.dealSpecialDamageTo({
        side: 'both',
        target: {
          zone: ['center', 'collab'],
          not: { hasAttachment: { supportType: 'ツール', tag: '恐竜' } },
        },
        amount: 100,
        noLifeOnDown: true,
      });
    },
  },
  ai: {
    roleTags: ['search', 'removal', 'finisher'],
    synergyWith: { names: ['アキ・ローゼンタール'], tags: ['恐竜'] },
  },
};
