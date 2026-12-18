/** 金時 (hBP03-098) サポート・マスコット */
export default {
  number: 'hBP03-098',
  ai: { roleTags: ['draw'], synergyWith: { names: ['さくらみこ'] } },
  attached: { hpPlus() { return 20; } },
  triggers: {
    *onCollab(ctx) {
      if (ctx.sourceHolomem?.stack?.[0] && ctx.nameIs(ctx.sourceHolomem.stack[0], 'さくらみこ')) ctx.draw(1);
    },
  },
};
