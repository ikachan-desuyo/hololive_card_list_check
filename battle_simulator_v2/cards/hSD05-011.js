/** 一条莉々華 (hSD05-011) 赤・Debut・HP70 */
export default {
  number: 'hSD05-011',
  ai: { collabValue: ({ player }) => (player.center && (player.center.stack[0].tags || []).includes('ReGLOSS') && player.hand.length <= 5 && player.deck.length > 0 ? 28 : 0) },
  collabEffect: {
    name: '任せておきなさい！',
    *run(ctx) {
      if (ctx.findHolomems('self', { zone: 'center', tag: 'ReGLOSS' }).length === 0) return;
      if (ctx.player.hand.length <= 5) ctx.draw(1);
    },
  },
};
