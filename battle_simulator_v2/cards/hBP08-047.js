/**
 * 水宮枢 (hBP08-047) 青・Debut・HP120
 * コラボエフェクト「はい、天才！」: 後攻1T目なら1ドロー＋相手センターのバトン必要無色数ドロー
 */
export default {
  number: 'hBP08-047',
  ai: { collabValue: ({ engine, player }) => { const i = engine.state.players.indexOf(player); return (engine.state.firstPlayer != null && i >= 0 && i !== engine.state.firstPlayer && player.turnCount === 1) && player.deck.length > 0 ? 70 : 0; } },
  collabEffect: {
    name: 'はい、天才！',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      const extra = ctx.opponent.center ? ctx.batonCostCount(ctx.opponent.center, '無色') : 0;
      ctx.draw(1 + extra);
    },
  },
};
