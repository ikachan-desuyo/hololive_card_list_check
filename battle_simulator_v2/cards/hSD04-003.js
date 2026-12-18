/** 癒月ちょこ (hSD04-003) 紫・Debut・HP60 */
export default {
  number: 'hSD04-003',
  collabEffect: {
    name: 'グッイブニ～ング',
    *run(ctx) {
      if (ctx.player.oshi && ctx.engine._hasColorCard(ctx.player.oshi, '紫')) ctx.draw(1);
    },
  },
};
