/**
 * 角巻わため (hBP07-009) 白・Debut・HP130
 * アーツ「ガブガブ！」(20+): [センターポジション限定]+20
 */
export default {
  number: 'hBP07-009',
  arts: {
    'ガブガブ！': {
      dmgBonus: (ctx) => (ctx.inSourceZone('center') ? 20 : 0),
    },
  },
};
