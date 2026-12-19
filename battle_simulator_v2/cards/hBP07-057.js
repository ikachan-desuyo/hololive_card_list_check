/**
 * 猫又おかゆ (hBP07-057) 青・2nd・HP200
 * コラボエフェクト「君と遊ぶとドキドキしちゃう…」: 相手1人に特殊30
 * アーツ「おりゃー！！油断したでしょ～」(100): 推し〈猫又おかゆ〉＆相手バックにダメ100+ありなら相手1人に特殊50
 */
export default {
  number: 'hBP07-057',
  ai: { collabValue: ({ engine, player }) => { const opp = engine.state.players[1 - engine.state.players.indexOf(player)]; return engine._stageHolomems(opp).length > 0 ? 45 : 0; } },
  collabEffect: {
    name: '君と遊ぶとドキドキしちゃう…',
    *run(ctx) {
      yield* ctx.dealSpecialDamageTo({ target: {}, amount: 30 });
    },
  },
  arts: {
    'おりゃー！！油断したでしょ～': {
      *run(ctx) {
        if (!ctx.player.oshi || !ctx.nameIs(ctx.player.oshi, '猫又おかゆ')) return;
        if (ctx.findHolomems('opp', { zone: 'back', damageTaken: { gte: 100 } }).length === 0) return;
        yield* ctx.dealSpecialDamageTo({ target: {}, amount: 50 });
      },
    },
  },
};
