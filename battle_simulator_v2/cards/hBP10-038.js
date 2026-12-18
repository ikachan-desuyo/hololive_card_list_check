/** アキ・ローゼンタール 2nd（hBP10-038） */
export default {
  number: 'hBP10-038',
  collabEffect: {
    name: '神加護',
    *run(ctx) {
      yield* ctx.healHolomems({
        target: { name: 'アキ・ローゼンタール', hasAttachment: { supportType: 'ツール', tag: '恐竜' } },
        amount: 30,
        select: 'all',
      });
    },
  },
  arts: {
    'テイムがうまくいきますように': {
      dmgBonus: (ctx) => (
        ctx.findHolomems('self', { hasAttachment: { supportType: 'ツール', tag: '恐竜' } }).length > 0 ? 40 : 0
      ),
    },
  },
  ai: { roleTags: ['wall', 'finisher'], synergyWith: { names: ['アキ・ローゼンタール'], tags: ['恐竜'] } },
};
