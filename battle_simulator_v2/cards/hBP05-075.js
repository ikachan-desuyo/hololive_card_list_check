/** 牛丼 (hBP05-075) サポート・イベント */
export default {
  number: 'hBP05-075',
  ai: { roleTags: ['ramp', 'wall'] },
  support: {
    *run(ctx) {
      const targets = yield* ctx.addTurnBuff({
        select: 'choose',
        kind: 'batonCostReduce',
        amount: 2,
        extra: { color: '無色' },
        title: 'バトンタッチ無色-2＋HP20回復するホロメンを選択',
      });
      if (targets[0]) ctx.heal(targets[0], 20);
    },
  },
};
