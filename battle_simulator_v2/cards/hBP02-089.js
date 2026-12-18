/** おるやんけ (hBP02-089) サポート・マスコット */
export default {
  number: 'hBP02-089',
  ai: { roleTags: ['draw'], synergyWith: { names: ['白上フブキ'] } },
  attached: { hpPlus() { return 20; } },
  triggers: {
    *onCollab(ctx) {
      if (ctx.sourceHolomem?.stack?.[0] && ctx.nameIs(ctx.sourceHolomem.stack[0], '白上フブキ')) ctx.draw(1);
    },
  },
};
