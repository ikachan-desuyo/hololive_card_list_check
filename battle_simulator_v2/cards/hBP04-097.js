/** 緑の試験管 (hBP04-097) サポート・ツール */
export default {
  number: 'hBP04-097',
  ai: { roleTags: ['comboPiece'], synergyWith: { names: ['博衣こより'], tags: ['秘密結社holoX'] } },
  attached: { artsPlus: () => 10 },
  activatedAbilities: [{
    name: 'holoX再起動',
    oncePerTurn: false,
    canUse: (ctx) => ctx.nameIs(ctx.sourceHolomem.stack[0], '博衣こより')
      && (ctx.isBloomLevel(ctx.sourceHolomem, '1st') || ctx.isBloomLevel(ctx.sourceHolomem, '2nd'))
      && ctx.sourceHolomem.cheers.length >= 1,
    *run(ctx) {
      const paid = yield* ctx.payCost({ type: 'selfCheer', count: 1, title: 'コスト: アーカイブするエールを選択' });
      if (!paid.paid) return;
      const target = yield ctx.chooseHolomem({
        side: 'self',
        filter: { rested: true, tag: '秘密結社holoX' },
        title: 'アクティブにする #秘密結社holoX のホロメンを選択',
      });
      if (target) ctx.setActive(target.holomem);
    },
  }],
};
