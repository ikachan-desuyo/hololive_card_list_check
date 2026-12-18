/** Riscot (hBP03-104) サポート・マスコット */
export default {
  number: 'hBP03-104',
  ai: { synergyWith: { names: ['アユンダ・リス'] } },
  attached: { artsPlus() { return 10; } },
  triggers: {
    *onCollab(ctx) {
      if (!ctx.sourceHolomem?.stack?.[0] || !ctx.nameIs(ctx.sourceHolomem.stack[0], 'アユンダ・リス')) return;
      yield* ctx.moveCheers({
        to: { self: true },
        count: 1,
        optional: true,
        title: 'このホロメンに付け替えるエールを選択（自分のステージ・任意）',
      });
    },
  },
};
