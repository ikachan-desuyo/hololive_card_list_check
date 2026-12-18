/** 風真いろは (hSD06-003) 緑・Debut・HP80 */
export default {
  number: 'hSD06-003',
  arts: {
    '一刀両断叩き斬る': {
      dmgBonus: (ctx) => (ctx.findHolomems('self', { zone: 'center', damaged: true }).length > 0 ? 10 : 0),
    },
  },
};
