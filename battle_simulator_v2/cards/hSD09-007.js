/** 不知火フレア (hSD09-007) 黄・Debut・HP100 */
export default {
  number: 'hSD09-007',
  triggers: {
    *onDown(ctx) {
      if (ctx.state.turnPlayer === ctx.playerIdx) return;
      if (!ctx.inSourceZone('collab')) return;
      if (ctx.player.life.length >= ctx.opponent.life.length) return;
      ctx.sourceHolomem.lifeReductionOnDown = 1;
      ctx.log('「クールダウンしよ」: このダウンで減るライフ-1');
    },
  },
};
