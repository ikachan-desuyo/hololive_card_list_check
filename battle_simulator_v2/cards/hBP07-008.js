/**
 * 角巻わため (hBP07-008)
 * コラボエフェクト「もういっぺぇ」: 後攻1T目なら自〈角巻わため〉1人は同じアーツをもう1回使える (Q590)
 */
export default {
  number: 'hBP07-008',
  ai: { collabValue: ({ engine, player }) => { const i = engine.state.players.indexOf(player); return (engine.state.firstPlayer != null && i >= 0 && i !== engine.state.firstPlayer && player.turnCount === 1) ? 70 : 0; } },
  collabEffect: {
    name: 'もういっぺぇ',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      yield* ctx.buffHolomems({
        target: { name: '角巻わため' },
        select: 'choose',
        kind: 'reArts',
        amount: 0,
        extra: { used: false },
        title: 'アーツをもう1回使える〈角巻わため〉を選択',
        description: 'アーツを使った後もう1回同じアーツを使える',
      });
    },
  },
};
