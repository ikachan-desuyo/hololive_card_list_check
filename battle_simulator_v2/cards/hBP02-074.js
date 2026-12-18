/** 魔法少女クロヱ (hBP02-074) 無色・Spot */
export default {
  number: 'hBP02-074',
  ai: { roleTags: ['search'] },
  collabEffect: {
    name: '荒波をゆく奔放の牙！',
    *run(ctx) {
      yield* ctx.rollDiceFlow({
        optional: true,
        title: 'サイコロを1回振りますか？',
        branches: [{
          test: (v) => v % 2 === 0,
          *run(c) {
            yield* c.searchDeckToHand({
              match: { supportType: 'ツール' },
              title: '手札に加えるツール1枚を選択（公開、任意）',
            });
          },
        }],
      });
    },
  },
};
