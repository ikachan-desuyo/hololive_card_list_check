/**
 * ベスティア・ゼータ (hBP07-015) 白・Debut・HP130
 * コラボエフェクト「Adopt Me？」: 後攻1T目ならデッキから#ID3期生Buzzホロメン1枚サーチ
 */
export default {
  number: 'hBP07-015',
  ai: { collabValue: ({ engine, player }) => { const i = engine.state.players.indexOf(player); return (engine.state.firstPlayer != null && i >= 0 && i !== engine.state.firstPlayer && player.turnCount === 1) && player.deck.length > 0 ? 60 : 0; } },
  collabEffect: {
    name: 'Adopt Me？',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', buzz: true, tag: 'ID3期生' },
        title: '手札に加える #ID3期生 のBuzzホロメンを選択（任意）',
      });
    },
  },
};
