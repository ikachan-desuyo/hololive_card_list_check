/** 癒月ちょこ (hBP05-053) 紫・Debut */
export default {
  number: 'hBP05-053',
  ai: { roleTags: ['draw'], synergyWith: { names: ['癒月ちょこ'] } },
  collabEffect: {
    name: 'すうすう…',
    *run(ctx) {
      if (ctx.isFirstTurnGoingSecond() && ctx.nameIs(ctx.player.oshi, '癒月ちょこ')) ctx.draw(2);
    },
  },
};
