/** フブラ (hBP02-092) サポート・マスコット */
export default {
  number: 'hBP02-092',
  ai: { synergyWith: { names: ['白上フブキ'] } },
  attached: { hpPlus() { return 20; } },
  activatedAbilities: [{
    name: 'フブラ',
    oncePerTurn: true,
    canUse(ctx) {
      if (!ctx.nameIs(ctx.sourceHolomem.stack[0], '白上フブキ')) return false;
      return ctx.holomems('self').reduce((n, e) => n + e.holomem.cheers.length, 0) >= 2;
    },
    *run(ctx) {
      const paid = yield* ctx.payCost({
        type: 'stageCheer',
        count: 2,
        title: 'コスト: アーカイブするエールを選択',
      });
      if (!paid.paid) return;
      yield* ctx.buffHolomems({
        select: 'self',
        kind: 'artsPlus',
        amount: 50,
        description: 'フブラ: このターンのアーツ+50',
      });
    },
  }],
};
