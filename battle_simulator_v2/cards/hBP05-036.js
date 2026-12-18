/** 星街すいせい (hBP05-036) 赤・Debut */
export default {
  number: 'hBP05-036',
  ai: { roleTags: ['finisher'] },
  arts: {
    '声出し最高！': {
      dmgBonus: (ctx) => ctx.findHolomems('opp', { zone: 'back', damaged: true }).length > 0 ? 20 : 0,
    },
  },
};
