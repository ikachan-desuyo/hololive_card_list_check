/**
 * IRyS (hBP08-011) 白・1st・HP170
 * コラボエフェクト「The Hot Pink One」: 白エール付きなら1ドロー
 * アーツ「Hot Ending」(30): 紫エール付きなら1ドロー
 */
export default {
  number: 'hBP08-011',
  ai: { collabValue: () => 40 },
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
