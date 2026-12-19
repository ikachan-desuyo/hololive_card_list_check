/**
 * 音乃瀬奏 (hBP08-077) 黄・Debut・HP120
 * コラボエフェクト「歌ってみた、聴いてください」: 後攻1T目ならデッキから1st〈音乃瀬奏〉と〈リコーダー〉1枚ずつサーチ
 */
export default {
  number: 'hBP08-077',
  ai: { collabValue: ({ engine, player }) => { const i = engine.state.players.indexOf(player); return (engine.state.firstPlayer != null && i >= 0 && i !== engine.state.firstPlayer && player.turnCount === 1) && player.deck.length > 0 ? 75 : 0; } },
  collabEffect: {
    name: '歌ってみた、聴いてください',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      yield* ctx.searchDeckToHandEach({
        specs: [
          { match: { kind: 'holomen', name: '音乃瀬奏', level: '1st' }, title: '手札に加える 1stホロメンの〈音乃瀬奏〉を選択' },
          { match: { name: 'リコーダー' }, title: '手札に加える〈リコーダー〉を選択' },
        ],
      });
    },
  },
};
