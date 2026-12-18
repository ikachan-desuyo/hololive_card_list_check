/** 癒月ちょこ (hSD04-006) 紫・1st・HP130 */
export default {
  number: 'hSD04-006',
  arts: {
    '禁断のキッス': {
      *onDamageDealt(ctx, dealt) {
        if (ctx.sourceHolomem && dealt > 0) ctx.heal(ctx.sourceHolomem, dealt);
      },
    },
  },
};
