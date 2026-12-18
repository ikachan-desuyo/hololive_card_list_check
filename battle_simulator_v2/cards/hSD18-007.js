/** 森カリオペ (hSD18-007) 紫・1st・HP130 */
export default {
  number: 'hSD18-007',
  triggers: {
    *onDown(ctx) {
      if (ctx.state.turnPlayer === ctx.playerIdx) return;
      yield* ctx.revealTopDeckAndProcess({ count: 1, useRevealBonus: false, dest: 'archive' });
    },
  },
  arts: {
    '手伝ってもらって助かるよ': {
      dmgBonus: (ctx) => (ctx.hasAttachment(ctx.sourceHolomem, { supportType: 'ツール' }) ? 10 : 0),
    },
  },
};
