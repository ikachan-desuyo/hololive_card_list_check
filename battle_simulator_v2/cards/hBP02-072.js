/** 魔法少女シオン (hBP02-072) 無色・Spot */
export default {
  number: 'hBP02-072',
  ai: { roleTags: ['search'] },
  collabEffect: {
    name: '眠れる神秘を我が物に！',
    *run(ctx) {
      yield* ctx.rollDiceFlow({
        optional: true,
        title: 'サイコロを1回振りますか？（偶数でデッキからイベント1枚を手札に加える）',
        branches: [{
          test: (v) => v % 2 === 0,
          *run(c) {
            yield* c.searchDeckToHand({
              match: { supportType: 'イベント' },
              title: '手札に加えるイベントを選択',
            });
          },
        }],
      });
    },
  },
};
