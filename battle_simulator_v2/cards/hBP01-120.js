/** がんも (hBP01-120) サポート・マスコット */
export default {
  number: 'hBP01-120',
  ai: { synergyWith: { names: ['鷹嶺ルイ'] } },
  attached: {
    artsPlus() { return 10; },
  },
  triggers: {
    *onArtsUse(ctx) {
      const host = ctx.sourceHolomem;
      if (!host?.stack?.[0] || !ctx.nameIs(host.stack[0], '鷹嶺ルイ')) return;
      if (!ctx.inSourceZone('center')) return;
      ctx.draw(1);
    },
  },
};
