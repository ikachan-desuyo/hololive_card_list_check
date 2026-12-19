/**
 * IRyS (hBP08-011) 白・1st・HP170
 * コラボエフェクト「The Hot Pink One」: 白エール付きなら1ドロー
 * アーツ「Hot Ending」(30): 紫エール付きなら1ドロー
 */
export default {
  number: 'hBP08-011',
  ai: { collabValue: ({ engine, player, holomem }) => { const i = engine.state.players.indexOf(player); return player.deck.length > 0 && holomem && engine._effectContext(i).cheerCountOfColor(holomem, '白') > 0 ? 40 : 0; } },
  collabEffect: {
    name: 'The Hot Pink One',
    *run(ctx) {
      if (ctx.sourceHolomem && ctx.cheerCountOfColor(ctx.sourceHolomem, '白') > 0) ctx.draw(1);
    },
  },
  arts: {
    'Hot Ending': {
      *run(ctx) {
        if (ctx.sourceHolomem && ctx.cheerCountOfColor(ctx.sourceHolomem, '紫') > 0) ctx.draw(1);
      },
    },
  },
};
