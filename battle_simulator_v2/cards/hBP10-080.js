/** ジジ・ムリン 2nd（hBP10-080） */
export default {
  number: 'hBP10-080',
  activatedAbilities: [{
    name: 'パズルゴッド',
    oncePerTurn: true,
    canUse(ctx) {
      return ctx.findHolomems('self', { name: 'ジジ・ムリン', minStackedLower: 1 }).length > 0;
    },
    *run(ctx) {
      const host = yield ctx.chooseHolomem({
        side: 'self',
        filter: { name: 'ジジ・ムリン', minStackedLower: 1 },
        title: '重なっているホロメンをアーカイブする〈ジジ・ムリン〉を選択',
      });
      if (!host) return;
      const lower = host.holomem.stack.slice(1);
      const card = yield ctx.chooseCard({
        cards: lower,
        title: 'アーカイブする重なっているホロメンを選択',
        optional: false,
      });
      if (!card) return;
      const li = host.holomem.stack.indexOf(card);
      if (li > 0) {
        host.holomem.stack.splice(li, 1);
        ctx.player.archive.push(card);
        ctx.log(`${ctx.player.name}: ${card.name} をアーカイブした（パズルゴッド）`);
      }
      const restedTargets = ctx.findHolomems('self', { name: 'ジジ・ムリン', rested: true });
      if (restedTargets.length === 0) return;
      const tgt = yield ctx.chooseHolomem({
        side: 'self',
        filter: { name: 'ジジ・ムリン', rested: true },
        title: 'アクティブにする〈ジジ・ムリン〉を選択',
      });
      if (tgt) tgt.holomem.rested = false;
    },
  }],
  arts: {
    'グレムリンイリュージョン': {
      *run(ctx) {
        if ((ctx.sourceHolomem?.stack?.length || 1) - 1 === 0) {
          yield* ctx.dealSpecialDamageTo({ target: { zone: ['collab', 'back'] }, amount: 30 });
        }
      },
    },
  },
  ai: { roleTags: ['comboPiece', 'removal'], synergyWith: { names: ['ジジ・ムリン'] } },
};
