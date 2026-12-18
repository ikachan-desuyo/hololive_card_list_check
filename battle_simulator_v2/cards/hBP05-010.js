/** 白銀ノエル (hBP05-010) 白・1st */
export default {
  number: 'hBP05-010',
  ai: { roleTags: ['wall'], synergyWith: { names: ['牛丼'], tags: ['3期生'] } },
  arts: {
    '生きる力': { dmgBonus: (ctx) => ctx.usedSupportNamed('牛丼') ? 30 : 0 },
  },
  oppArtsTargetRestrict(src, engine, defender) {
    if (engine._zoneOf(src) !== 'collab') return null;
    return defender.center && (defender.center.stack[0].tags || []).includes('3期生') ? ['collab'] : null;
  },
};
