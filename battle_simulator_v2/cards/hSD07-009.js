/** 不知火フレア (hSD07-009) 黄・2nd・HP180 */
export default {
  number: 'hSD07-009',
  auraDamageDelta: (src, target, zone) => (src === target && zone === 'center' ? -10 : 0),
  arts: {
    '情熱ステージ': {
      dmgBonus: (ctx) => (ctx.player.life.length <= 3 ? 70 : 0),
    },
  },
};
