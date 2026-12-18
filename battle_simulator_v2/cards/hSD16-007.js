/** さくらみこ (hSD16-007) 赤・1st・HP130 */
export default {
  number: 'hSD16-007',
  triggers: {
    *onDown(ctx) {
      if (ctx.state.turnPlayer === ctx.playerIdx) return;
      ctx.draw(1);
    },
  },
  arts: {
    'みこの耳かきスキルに蕩けちゃえ': {
      *run(ctx) {
        if (!ctx.inSourceZone('center')) return;
        const roll = yield* ctx.rollDice();
        if (roll === 3 || roll === 5) ctx.addArtBonus(10, `サイコロ${roll}（3か5）`);
      },
    },
  },
};
