/** 雪花ラミィ (hBP04-047) 青・1st */
export default {
  number: 'hBP04-047',
  ai: { roleTags: ['removal'], synergyWith: { names: ['雪民', '雪花ラミィ'] }, collabValue: ({ engine, player, opp }) => (engine._stageHolomems(player).some((h) => engine._nameIs(h.stack[0], '雪花ラミィ') && (h.attachments || []).some((a) => engine._nameIs(a, '雪民'))) && engine._stageHolomems(opp).length > 0 ? 28 : 0), },
  collabEffect: {
    name: 'fleur',
    *run(ctx) {
      if (ctx.findHolomems('self', { name: '雪花ラミィ', hasAttachment: { name: '雪民' } }).length === 0) return;
      yield* ctx.dealSpecialDamageTo({ side: 'opp', amount: 20, noLifeOnDown: true });
    },
  },
};
