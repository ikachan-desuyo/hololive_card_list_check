/** 博衣こより (hSD06-008) 白・Debut・HP70 */
export default {
  number: 'hSD06-008',
  ai: { collabValue: ({ player }) => (player.center && (player.center.stack[0].tags || []).includes('秘密結社holoX') && player.hand.length <= 5 && player.deck.length > 0 ? 28 : 0) },
  collabEffect: {
    name: 'ずのー！',
    *run(ctx) {
      if (ctx.findHolomems('self', { zone: 'center', tag: '秘密結社holoX' }).length === 0) return;
      if (ctx.player.hand.length <= 5) ctx.draw(1);
    },
  },
};
