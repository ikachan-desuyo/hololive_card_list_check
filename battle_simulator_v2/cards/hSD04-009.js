/** 癒月ちょこ (hSD04-009) 紫・2nd・HP190 */
export default {
  number: 'hSD04-009',
  arts: {
    'あくとっ': {
      dmgBonus: (ctx) => ctx.countSupportThisTurn((c) => c.kind === 'support' && c.supportType === 'イベント') * 40,
    },
  },
};
