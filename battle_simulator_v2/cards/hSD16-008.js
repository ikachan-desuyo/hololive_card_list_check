/** さくらみこ (hSD16-008) 赤・1st・HP140 */
export default {
  number: 'hSD16-008',
  collabEffect: {
    name: '待ってたにぇ',
    *run(ctx) {
      const value = yield* ctx.rollDice();
      if (value !== 3 && value !== 5) return;
      yield* ctx.recoverArchiveToHand({ match: { name: '35P' }, count: 1, title: 'アーカイブから手札に戻す〈35P〉を選択' });
    },
  },
};
