/** 大空スバル (hSD19-003) 黄・Debut・HP80 */
export default {
  number: 'hSD19-003',
  arts: {
    '今日もあなたのそばに -スバル-': {
      dmgBonus: (ctx) => (ctx.player.life.length <= 2 ? 10 : 0),
    },
  },
};
