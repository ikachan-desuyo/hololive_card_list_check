/** 夏色まつり (hBP06-074) 黄・1st */
export default {
  number: 'hBP06-074',
  ai: { roleTags: ['finisher'], collabValue: ({ player }) => ((player.supportsPlayedThisTurn || []).length > 0 && player.center ? Math.min(36, 12 + Math.min(3, (player.supportsPlayedThisTurn || []).length) * 8) : 0), },
  collabEffect: {
    name: '天使界隈',
    *run(ctx) {
      const count = Math.min(3, ctx.countSupportThisTurn(() => true));
      if (count <= 0) return;
      yield* ctx.addTurnBuff({
        target: { zone: 'center' },
        select: 'all',
        kind: 'artsPlus',
        amount: count * 10,
        description: `このターン、自分のセンターホロメンのアーツ+${count * 10}（サポート${count}枚）`,
      });
    },
  },
};
