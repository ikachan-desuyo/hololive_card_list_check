/** ハコス・ベールズ (hBP06-044) 赤・1st */
export default {
  number: 'hBP06-044',
  ai: { roleTags: ['finisher'], synergyWith: { numbers: ['hBP06-005'] } },
  arts: {
    'ホイールオブフォーチュン': {
      *run(ctx) {
        if (ctx.player.spOshiSkillUsedInfo?.oshiNumber !== 'hBP06-005') return;
        const value = yield* ctx.rollDice();
        ctx.addArtBonus(value * 10, `サイコロの目${value}×10`);
      },
    },
  },
};
