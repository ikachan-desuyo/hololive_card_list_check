/** 大空スバル (hBP04-070) 黄・1st */
export default {
  number: 'hBP04-070',
  ai: { roleTags: ['finisher'] },
  collabEffect: {
    name: '全力で頑張るから',
    *run(ctx) {
      const entry = yield ctx.chooseHolomem({
        side: 'self',
        title: 'アーツを強化するホロメンを選択',
      });
      if (!entry) return;
      // Q417: 解決時点のエール枚数（最大3）をスナップショット固定する
      const amount = Math.min(entry.holomem.cheers.length, 3) * 10;
      if (amount <= 0) return;
      yield* ctx.addTurnBuff({
        target: { only: entry.holomem },
        select: 'all',
        kind: 'artsPlus',
        amount,
        description: `このターンの間、${entry.top.name} のアーツ+${amount}（全力で頑張るから）`,
      });
    },
  },
};
