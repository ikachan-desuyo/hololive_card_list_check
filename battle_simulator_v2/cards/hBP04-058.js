/** ラプラス・ダークネス (hBP04-058) 紫・1st */
export default {
  number: 'hBP04-058',
  ai: { roleTags: ['removal'] },
  collabEffect: {
    name: '貴様の運命試してみるか？',
    *run(ctx) {
      const rolls = yield* ctx.rollDiceFlow({ count: 3, optional: true, title: 'サイコロを3回振りますか？' });
      const odds = rolls.filter((v) => v % 2 === 1).length;
      if (odds > 0) {
        yield* ctx.dealSpecialDamageTo({ target: { zone: 'center' }, side: 'opp', amount: odds * 10, select: 'unique' });
      }
    },
  },
};
