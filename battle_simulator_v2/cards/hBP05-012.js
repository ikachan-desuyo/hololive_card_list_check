/** 白銀ノエル (hBP05-012) 白・2nd */
export default {
  number: 'hBP05-012',
  ai: { roleTags: ['finisher'], synergyWith: { tags: ['3期生'] } },
  arts: {
    '騎士団の道': { dmgBonus: (ctx) => ctx.sourceHolomem?.damage > 0 ? 40 : 0 },
    '慈悲の一撃': {
      dmgBonus: (ctx) => ctx.inSourceZone('center') && ctx.findHolomems('self', { zone: 'collab', tag: '3期生' }).length > 0 ? 30 : 0,
    },
  },
};
