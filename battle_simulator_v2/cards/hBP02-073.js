/** 魔法少女マリン (hBP02-073) 無色・Spot */
export default {
  number: 'hBP02-073',
  ai: { roleTags: ['search'] },
  collabEffect: {
    name: 'きらめくお宝、ロックオン！',
    *run(ctx) {
      yield* ctx.rollDiceFlow({
        optional: true,
        title: 'サイコロを1回振りますか？（偶数: デッキからファン1枚を手札へ）',
        branches: [{
          test: (v) => v % 2 === 0,
          *run(c) {
            yield* c.searchDeckToHand({
              match: { supportType: 'ファン' },
              title: '手札に加えるファンを選択',
            });
          },
        }],
      });
    },
  },
};
