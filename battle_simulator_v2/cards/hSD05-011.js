/** 一条莉々華 (hSD05-011) 赤・Debut・HP70 */
export default {
  number: 'hSD05-011',
  collabEffect: {
    name: '任せておきなさい！',
    *run(ctx) {
      if (ctx.findHolomems('self', { zone: 'center', tag: 'ReGLOSS' }).length === 0) return;
      if (ctx.player.hand.length <= 5) ctx.draw(1);
    },
  },
};
