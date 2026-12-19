/**
 * モココ・アビスガード (hBP08-034) 赤・Debut・HP120
 * コラボエフェクト「FUWAMOCOを信じて！」: 後攻1T目ならデッキからDebut〈フワワ〉と〈モココ〉1枚ずつステージへ
 */
export default {
  number: 'hBP08-034',
  ai: { collabValue: ({ engine, player }) => { const i = engine.state.players.indexOf(player); return (engine.state.firstPlayer != null && i >= 0 && i !== engine.state.firstPlayer && player.turnCount === 1) && player.deck.length > 0 && engine._stageCount(player) < 6 ? 80 : 0; } },
  collabEffect: {
    name: 'FUWAMOCOを信じて！',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      try {
        for (const name of ['フワワ・アビスガード', 'モココ・アビスガード']) {
          yield* ctx.searchDeckToStage({
            match: { kind: 'holomen', level: 'Debut', name },
            count: 1, shuffle: false,
            title: `ステージに出すDebutの〈${name}〉を選択`,
          });
        }
      } finally {
        ctx.shuffleDeck();
      }
    },
  },
};
