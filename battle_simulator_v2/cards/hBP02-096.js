/** イヌ (hBP02-096) サポート・マスコット */
export default {
  number: 'hBP02-096',
  ai: { roleTags: ['ramp'], synergyWith: { names: ['沙花叉クロヱ'], tags: ['秘密結社holoX'] } },
  attached: { artsPlus() { return 10; } },
  triggers: {
    *onOpponentDown(ctx) {
      if (!ctx.sourceHolomem?.stack?.[0] || !ctx.nameIs(ctx.sourceHolomem.stack[0], '沙花叉クロヱ')) return;
      yield* ctx.sendCheerFromArchive({
        target: { tag: '秘密結社holoX' },
        optional: true,
        title: '#秘密結社holoXホロメンに送るアーカイブのエールを選択',
      });
    },
  },
};
