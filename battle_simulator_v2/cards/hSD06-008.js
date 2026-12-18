/** 博衣こより (hSD06-008) 白・Debut・HP70 */
export default {
  number: 'hSD06-008',
  collabEffect: {
    name: 'ずのー！',
    *run(ctx) {
      if (ctx.findHolomems('self', { zone: 'center', tag: '秘密結社holoX' }).length === 0) return;
      if (ctx.player.hand.length <= 5) ctx.draw(1);
    },
  },
};
