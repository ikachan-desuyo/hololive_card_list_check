/** 鈴鳴つづり 1st（hBP10-074） */
function stageCheerTotal(ctx, side) {
  const idx = side === 'opp' ? 1 - ctx.playerIdx : ctx.playerIdx;
  return ctx.holomems(side).reduce((s, e) => s + ctx.engine._cheerCountValue(e.holomem, idx), 0);
}

export default {
  number: 'hBP10-074',
  collabEffect: {
    name: '渡す手紙はどこだっけ？',
    *run(ctx) {
      if (stageCheerTotal(ctx, 'self') < stageCheerTotal(ctx, 'opp')) {
        ctx.draw(2);
        yield* ctx.returnCardsToDeck({ from: 'hand', count: 1, dest: 'bottom', order: false });
      } else {
        ctx.draw(1);
      }
    },
  },
  ai: { roleTags: ['draw'], synergyWith: { names: ['鈴鳴つづり'], tags: ['アソビ★まわり隊！'] } },
};
