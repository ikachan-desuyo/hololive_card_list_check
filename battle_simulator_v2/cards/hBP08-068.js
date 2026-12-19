/**
 * 一伊那尓栖 (hBP08-068) 紫・Debut・HP140
 * コラボエフェクト「きタコれ！」: 後攻1T目なら相手全員を全色扱いにする
 * アーツ「引きこもり娘は外出の夢を見た」(10): 相手推しと異なる色を持つ相手センター/コラボに特殊20
 */
export default {
  number: 'hBP08-068',
  ai: { collabValue: ({ engine, player }) => { const i = engine.state.players.indexOf(player); const opp = engine.state.players[1 - i]; return (engine.state.firstPlayer != null && i >= 0 && i !== engine.state.firstPlayer && player.turnCount === 1 && engine._stageHolomems(opp).length > 0) ? 45 : 0; } },
  collabEffect: {
    name: 'きタコれ！',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      yield* ctx.buffHolomems({
        side: 'opp', target: {}, kind: 'treatedAllColors', amount: 0,
        description: 'このターン、相手ホロメン全員はすべての色を持つホロメンとして扱う',
      });
    },
  },
  arts: {
    '引きこもり娘は外出の夢を見た': {
      *run(ctx) {
        yield* ctx.dealSpecialDamageTo({
          target: { zone: ['center', 'collab'], diffColorFrom: 'oppOshi' },
          select: 'all', amount: 20,
        });
      },
    },
  },
};
