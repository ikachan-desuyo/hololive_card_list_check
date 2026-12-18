/**
 * オーロ・クロニー (hBP07-055) 青・2nd・HP190
 * ブルームエフェクト「約束の未来へ」: 自#Promise 1人アーツ+50
 */
export default {
  number: 'hBP07-055',
  ai: { bloomValue: 55 },
  bloomEffect: {
    name: '約束の未来へ',
    *run(ctx) {
      yield* ctx.buffHolomems({
        target: { tag: 'Promise' },
        select: 'choose',
        kind: 'artsPlus',
        amount: 50,
        title: 'このターン アーツ+50する #Promise ホロメンを選択',
      });
    },
  },
};
