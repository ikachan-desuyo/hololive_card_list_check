/** IRyS (hBP04-015) 白・1st・Buzz */
export default {
  number: 'hBP04-015',
  ai: { roleTags: ['finisher'], synergyWith: { tags: ['Promise'] } },
  arts: {
    'The Race Queen': {
      dmgBonus: (ctx) => Math.min(ctx.findHolomems('self', { tag: 'Promise' }).length, 4) * 10,
    },
  },
};
