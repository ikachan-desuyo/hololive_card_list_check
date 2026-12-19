/**
 * セシリア・イマーグリーン (hBP08-021) 緑・Debut・HP120
 * コラボエフェクト「Automaton，Roll Out!」: 後攻1T目ならデッキから〈Otomo〉2枚サーチ
 */
export default {
  number: 'hBP08-021',
  ai: { collabValue: ({ engine, player }) => { const i = engine.state.players.indexOf(player); return (engine.state.firstPlayer != null && i >= 0 && i !== engine.state.firstPlayer && player.turnCount === 1) && player.deck.length > 0 ? 70 : 0; } },
  collabEffect: {
    name: 'Automaton，Roll Out!',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      yield* ctx.searchDeckToHand({
        match: { name: 'Otomo' }, count: 2,
        title: '手札に加える〈Otomo〉を選択（最大2枚・見つからなかったことにも可）',
      });
    },
  },
};
