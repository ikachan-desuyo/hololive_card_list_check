/** 尾丸ポルカ (hSD07-012) 赤・Debut・HP50 */
export default {
  number: 'hSD07-012',
  collabEffect: {
    name: '僕らに水を',
    *run(ctx) {
      if (ctx.findHolomems('self', { zone: 'center', name: '不知火フレア' }).length === 0) return;
      if (ctx.player.hand.length < ctx.opponent.hand.length) ctx.draw(1);
    },
  },
};
