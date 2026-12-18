/** 大空スバル (hSD19-009) 黄・2nd・HP180 */
export default {
  number: 'hSD19-009',
  arts: {
    'ダンシング・プレアデス': {
      dmgBonus: (ctx) => (ctx.player.life.length <= 2 ? 10 : 0),
    },
  },
};
