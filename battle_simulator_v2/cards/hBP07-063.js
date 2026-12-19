/**
 * AZKi (hBP07-063) 紫・Debut・HP120
 * コラボエフェクト「ドキドキ夜キャンプ…」: 後攻1T目＆推し〈AZKi〉なら相手ステージのエール1枚を相手エールデッキ下へ
 */
export default {
  number: 'hBP07-063',
  ai: { collabValue: ({ engine, player }) => { const i = engine.state.players.indexOf(player); const opp = engine.state.players[1 - i]; return (engine.state.firstPlayer != null && i >= 0 && i !== engine.state.firstPlayer && player.turnCount === 1 && player.oshi && engine._nameIs(player.oshi, 'AZKi') && engine._stageHolomems(opp).some((h) => h.cheers.length > 0)) ? 65 : 0; } },
  collabEffect: {
    name: 'ドキドキ夜キャンプ…',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond() && !!ctx.player.oshi && ctx.nameIs(ctx.player.oshi, 'AZKi'),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      if (!ctx.player.oshi || !ctx.nameIs(ctx.player.oshi, 'AZKi')) return;
      yield* ctx.returnCheerToCheerDeckBottom({ from: 'stage', side: 'opp', count: 1 });
    },
  },
};
