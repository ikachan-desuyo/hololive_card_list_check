/** 不知火フレア (hSD07-004) 黄・Debut・HP100 */
export default {
  number: 'hSD07-004',
  arts: {
    'ワンダフルライフ': {
      dmgBonus: (ctx) => (ctx.player.hand.length < ctx.opponent.hand.length ? 10 : 0),
    },
  },
};
