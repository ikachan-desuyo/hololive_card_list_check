/** ネジマキツネ (hBP02-090) サポート・マスコット */
export default {
  number: 'hBP02-090',
  ai: { synergyWith: { names: ['白上フブキ'] } },
  attached: { hpPlus() { return 20; } },
  triggers: {
    *onDown(ctx) {
      const downed = ctx.sourceHolomem;
      if (!downed || !ctx.nameIs(downed.stack[0], '白上フブキ')) return;
      yield* ctx.moveCheers({
        from: { self: true },
        to: { excludeSelf: true },
        count: 1,
        optional: false,
        title: '付け替えるエール1枚を選択',
      });
    },
  },
};
