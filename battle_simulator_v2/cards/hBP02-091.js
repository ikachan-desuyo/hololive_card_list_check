/** フブチュン (hBP02-091) サポート・マスコット */
export default {
  number: 'hBP02-091',
  ai: { roleTags: ['recycle'], synergyWith: { names: ['白上フブキ'] } },
  attached: { hpPlus() { return 20; } },
  triggers: {
    *onCollab(ctx) {
      if (!ctx.sourceHolomem?.stack?.[0] || !ctx.nameIs(ctx.sourceHolomem.stack[0], '白上フブキ')) return;
      yield* ctx.recoverArchiveToHand({
        match: { supportType: 'マスコット' },
        optional: true,
        title: 'アーカイブから手札に戻すマスコットを選択',
      });
    },
  },
};
