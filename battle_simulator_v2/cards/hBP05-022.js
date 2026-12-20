/** アイラニ・イオフィフティーン (hBP05-022) 緑・1st */
export default {
  number: 'hBP05-022',
  ai: { roleTags: ['finisher'], synergyWith: { tags: ['ID1期生'] }, collabValue: ({ engine, player }) => (engine._stageHolomems(player).reduce((s, h) => s + (h.cheers || []).length, 0) >= 4 && engine._stageHolomems(player).some((h) => (h.stack[0].tags || []).includes('ID1期生')) ? 24 : 0), },
  collabEffect: {
    name: '落日に染まる',
    *run(ctx) {
      const total = ctx.holomems('self').reduce((s, e) => s + e.holomem.cheers.length, 0);
      if (total < 4) return;
      yield* ctx.addTurnBuff({
        target: { tag: 'ID1期生' },
        select: 'choose',
        kind: 'artsPlus',
        amount: 20,
        title: 'このターン アーツ+20する #ID1期生 ホロメンを選択',
      });
    },
  },
};
