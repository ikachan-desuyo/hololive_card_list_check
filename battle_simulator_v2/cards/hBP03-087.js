/** コールアンドレスポンス (hBP03-087) サポート・イベント */
export default {
  number: 'hBP03-087',
  ai: {
    supportValue({ engine, player }) {
      const mem = engine._stageHolomems(player);
      return mem.length >= 2 && mem.some((h) => h.cheers.length > 0) ? 10 : 0;
    },
  },
  support: {
    canUse(ctx) {
      const mem = ctx.holomems('self');
      return mem.length >= 2 && mem.some((e) => e.holomem.cheers.length > 0);
    },
    *run(ctx) {
      yield* ctx.moveCheers({
        count: 1,
        optional: false,
        title: '付け替えるエールを選択',
      });
    },
  },
};
