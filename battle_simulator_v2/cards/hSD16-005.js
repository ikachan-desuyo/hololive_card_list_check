/** さくらみこ (hSD16-005) 赤・Debut・HP100 */
export default {
  number: 'hSD16-005',
  arts: {
    '桜風ランニング': {
      *run(ctx) {
        const roll = yield* ctx.rollDice();
        if (roll === 3 || roll === 5) ctx.draw(1);
      },
    },
  },
};
