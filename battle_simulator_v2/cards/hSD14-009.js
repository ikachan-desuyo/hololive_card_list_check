/** 白上フブキ (hSD14-009) 白・2nd・HP170 */
export default {
  number: 'hSD14-009',
  triggers: {
    *onDown(ctx) {
      if (ctx.state.turnPlayer === ctx.playerIdx) return;
      if (ctx.hasAttachment(ctx.sourceHolomem, { supportType: 'マスコット' })) ctx.draw(1);
    },
  },
};
