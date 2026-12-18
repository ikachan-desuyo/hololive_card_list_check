/** ラプラス・ダークネス (hBP06-071) 紫・2nd */
export default {
  number: 'hBP06-071',
  ai: { roleTags: ['finisher', 'draw', 'removal'] },
  arts: {
    'らぷらすといっしょ！': {
      *run(ctx) {
        const rolls = yield* ctx.rollDiceMany(3);
        const odds = rolls.filter((v) => v % 2 === 1).length;
        if (odds > 0) ctx.addArtBonus(odds * 20, `奇数${odds}回ぶんアーツ+${odds * 20}`);
      },
    },
    'みんなかつもくせよ！': {
      *run(ctx) {
        const rolls = yield* ctx.rollDiceMany(5);
        const odds = rolls.filter((v) => v % 2 === 1).length;
        for (let i = 0; i < odds; i++) {
          ctx.draw(1);
          yield* ctx.dealSpecialDamageTo({ target: { zone: ['center', 'collab'] }, side: 'opp', amount: 30, select: 'all' });
        }
      },
    },
  },
};
