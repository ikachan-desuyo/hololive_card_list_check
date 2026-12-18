/** アユンダ・リス 2nd（hBP10-025） */
export default {
  number: 'hBP10-025',
  bloomEffect: {
    name: '見て見て、雪だるま！',
    *run(ctx) {
      yield* ctx.moveCheers({
        min: 1,
        max: 3,
        distribute: true,
        optional: true,
      });
    },
  },
  arts: {
    '冬の奇跡': {
      *run(ctx) {
        const self = ctx.sourceHolomem;
        const ok = ['緑', '青', '黄'].every((c) => ctx.cheerCountOfColor(self, c) > 0);
        if (ok) ctx.draw(2);
      },
    },
  },
  ai: { roleTags: ['ramp', 'draw', 'finisher'], synergyWith: { names: ['アユンダ・リス'], tags: ['ID1期生'] } },
};
