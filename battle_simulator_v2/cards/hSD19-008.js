/** 大空スバル (hSD19-008) 黄・1st・HP150 */
export default {
  number: 'hSD19-008',
  arts: {
    '萌え萌えギュン': {
      dmgBonus: (ctx) => (ctx.inSourceZone('collab') && ctx.findHolomems('opp', { level: '2nd' }).length > 0 ? 20 : 0),
    },
  },
};
