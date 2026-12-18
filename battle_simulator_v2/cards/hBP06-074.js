/** 夏色まつり (hBP06-074) 黄・1st */
export default {
  number: 'hBP06-074',
  ai: { roleTags: ['finisher'] },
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
