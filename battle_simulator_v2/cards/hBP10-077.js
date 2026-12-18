/** 鈴鳴つづり 2nd（hBP10-077） */
function stageCheerTotal(ctx, side) {
  const idx = side === 'opp' ? 1 - ctx.playerIdx : ctx.playerIdx;
  return ctx.holomems(side).reduce((s, e) => s + ctx.engine._cheerCountValue(e.holomem, idx), 0);
}

export default {
  number: 'hBP10-077',
  collabEffect: {
    name: '最高のアソビを求めて',
    *run(ctx) {
      yield* ctx.sendCheerFromArchive({
        side: 'opp',
        min: 1,
        max: 3,
        singleTarget: true,
        optional: false,
      });
    },
  },
  arts: {
    'よしよししてあげます': {
      *run(ctx) {
        if (stageCheerTotal(ctx, 'self') < stageCheerTotal(ctx, 'opp')) {
          yield* ctx.buffHolomems({
            select: 'choose',
            count: 1,
            kind: 'artsPlus',
            amount: 30,
            description: 'よしよししてあげます（アーツ+30）',
          });
        }
      },
    },
  },
  ai: { roleTags: ['disrupt', 'comboPiece'], synergyWith: { names: ['鈴鳴つづり'], tags: ['アソビ★まわり隊！'] } },
};
