/** ラプラス・ダークネス (hSD03-011) 無色・Spot・HP60 */
export default {
  number: 'hSD03-011',
  arts: {
    '絶対、食わせてみせるわ': {
      *run(ctx) {
        if (ctx.player.hand.length <= 2) ctx.drawUntil(3);
      },
    },
  },
};
