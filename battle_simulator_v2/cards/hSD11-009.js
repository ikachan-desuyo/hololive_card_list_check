/** 水宮枢 (hSD11-009) 青・2nd・HP210 */
function debuffOppCenter(ctx, amount) {
  const center = ctx.opponent.center;
  if (!center) return;
  ctx.addTurnModifier({
    kind: 'batonCostReduce', color: '無色', amount,
    ownerIdx: 1 - ctx.playerIdx, targetUids: center.uid != null ? [center.uid] : undefined,
    match: (h) => h === center, untilTurn: ctx.state.turn + 1,
    description: `${center.stack[0].name} のバトンタッチ必要無色+${-amount}（次の相手ターン終了まで）`,
  });
}

export default {
  number: 'hSD11-009',
  collabEffect: { name: '感情の伝令者', *run(ctx) { debuffOppCenter(ctx, -3); } },
  arts: {
    'スゥイートオブセッション': {
      *run(ctx) {
        if (!ctx.artTarget) return;
        const num = ctx.batonCostCount(ctx.artTarget, '無色');
        if (num > 0) yield* ctx.dealSpecialDamageTo({ target: { only: ctx.artTarget }, select: 'unique', amount: num * 10 });
      },
    },
  },
};
