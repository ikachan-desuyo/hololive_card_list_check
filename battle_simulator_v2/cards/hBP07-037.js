/**
 * 赤井はあと (hBP07-037) 赤・Debut・HP100
 * コラボエフェクト「ちゃまと旅する！」: センターが〈赤井はあと〉なら1ドロー
 */
export default {
  number: 'hBP07-037',
  ai: { collabValue: ({ player, engine }) => (player.deck.length > 0 && player.center && engine._nameIs(player.center.stack[0], '赤井はあと') ? 40 : 0) },
  collabEffect: {
    name: 'ちゃまと旅する！',
    *run(ctx) {
      if (ctx.player.center && ctx.nameIs(ctx.player.center.stack[0], '赤井はあと')) {
        ctx.draw(1);
      }
    },
  },
};
