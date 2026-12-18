/** アユンダ・リス Debut（hBP10-021） */
export default {
  number: 'hBP10-021',
  collabEffect: {
    name: 'かわいいもの大好き！',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      yield* ctx.lookTopCheerDeckAndSend({
        count: 2,
        pick: 1,
        rest: 'archive',
      });
    },
  },
  ai: { roleTags: ['ramp'], synergyWith: { names: ['アユンダ・リス'], tags: ['ID1期生'] } },
};
