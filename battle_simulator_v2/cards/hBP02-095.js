/** ドクロくん (hBP02-095) サポート・マスコット */
export default {
  number: 'hBP02-095',
  ai: { roleTags: ['draw'], synergyWith: { names: ['宝鐘マリン'] } },
  attached: { artsPlus() { return 10; } },
  triggers: {
    *onBloom(ctx) {
      if (!ctx.sourceHolomem?.stack?.[0] || !ctx.nameIs(ctx.sourceHolomem.stack[0], '宝鐘マリン')) return;
      if (ctx.inSourceZone('center')) ctx.draw(1);
    },
  },
};
