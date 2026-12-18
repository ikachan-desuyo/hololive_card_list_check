/** エリザベス・ローズ・ブラッドフレイム (hSD13-005) 赤・1st・HP160 */
const tryGift = (ctx) => {
  if (ctx.state.turnPlayer === ctx.playerIdx || ctx.oncePerTurnUsed('hSD13-005:ERB')) return;
  ctx.markOncePerTurn('hSD13-005:ERB');
  if (ctx.sourceHolomem) ctx.sendCheerFromCheerDeckTop(ctx.sourceHolomem);
};

export default {
  number: 'hSD13-005',
  triggers: {
    *onAnyDown(ctx) {
      if (ctx.downedInfo?.ownerIdx !== ctx.playerIdx) return;
      if (!ctx.hasTag(ctx.downedInfo.card, 'Justice')) return;
      tryGift(ctx);
    },
    *onDown(ctx) { tryGift(ctx); },
  },
};
