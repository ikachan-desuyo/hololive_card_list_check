/** 水宮枢 (hSD11-007) 青・Debut・HP120 */
export default {
  number: 'hSD11-007',
  arts: {
    'しゅぴしゅわー': {
      *run(ctx) {
        const center = ctx.opponent.center;
        if (!center) return;
        ctx.addTurnModifier({
          kind: 'batonCostReduce', color: '無色', amount: -1,
          ownerIdx: 1 - ctx.playerIdx, targetUids: center.uid != null ? [center.uid] : undefined,
          match: (h) => h === center, untilTurn: ctx.state.turn + 1,
          description: `${center.stack[0].name} のバトンタッチ必要無色+1（次の相手ターン終了まで）`,
        });
      },
    },
  },
};
