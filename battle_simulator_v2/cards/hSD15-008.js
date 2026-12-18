/** 儒烏風亭らでん (hSD15-008) 緑・1st・HP140 */
export default {
  number: 'hSD15-008',
  triggers: {
    *onOpponentDown(ctx) { if (ctx.sourceHolomem) ctx.heal(ctx.sourceHolomem, 20); },
  },
  arts: {
    'きのこ狩り': {
      dmgBonus: (ctx) => (ctx.countSupportThisTurn((c) => c.supportType === 'イベント' && ctx.hasTag(c, 'きのこ')) > 0 ? 10 : 0),
    },
  },
};
