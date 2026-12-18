/** 兎田ぺこら (hBP05-015) 白・1st */
export default {
  number: 'hBP05-015',
  ai: { roleTags: ['ramp', 'draw'], synergyWith: { tags: ['3期生'] } },
  arts: {
    'にんじん…': {
      *run(ctx) {
        if (ctx.findHolomems('self', { tag: '3期生' }).length >= 3 && ctx.sourceHolomem) {
          ctx.sendCheerFromCheerDeckTop(ctx.sourceHolomem);
        }
      },
    },
    'いらないぺこ？': {
      *run(ctx) {
        if (ctx.engine._hasColorCard(ctx.player.oshi, '白')) ctx.draw(1);
      },
    },
  },
};
