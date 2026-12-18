/** ネリッサ・レイヴンクロフト (hBP05-058) 紫・Debut */
export default {
  number: 'hBP05-058',
  ai: { roleTags: ['ramp'], synergyWith: { names: ['ネリッサ・レイヴンクロフト'] } },
  collabEffect: {
    name: 'SUGOIDEKAI',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond() && !!ctx.player.oshi && ctx.nameIs(ctx.player.oshi, 'ネリッサ・レイヴンクロフト'),
    *run(ctx) {
      if (ctx.isFirstTurnGoingSecond() && ctx.nameIs(ctx.player.oshi, 'ネリッサ・レイヴンクロフト')) {
        ctx.millToHoloPower(1);
      }
    },
  },
};
