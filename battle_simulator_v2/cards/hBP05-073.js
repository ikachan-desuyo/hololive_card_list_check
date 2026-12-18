/** アユンダ・リス (hBP05-073) 黄・2nd */
export default {
  number: 'hBP05-073',
  ai: { roleTags: ['ramp', 'draw', 'finisher'], synergyWith: { names: ['アユンダ・リス'], tags: ['ID1期生'] } },
  collabEffect: {
    name: 'BRRRR',
    *run(ctx) {
      yield* ctx.lookTopCheerDeckAndSend({
        count: 3,
        pick: 1,
        target: { name: 'アユンダ・リス' },
        rest: 'bottom',
        orderRest: true,
        upTo: false,
      });
      ctx.draw(1);
    },
  },
  arts: {
    "IT's Time to RE4GE !!!!!": {
      dmgBonus(ctx) {
        if (!ctx.nameIs(ctx.player.oshi, 'アユンダ・リス')) return 0;
        const n = ctx.findHolomems('self', { tag: 'ID1期生' }).reduce((s, e) => s + e.holomem.cheers.length, 0);
        return Math.min(n, 10) * 10;
      },
    },
  },
};
