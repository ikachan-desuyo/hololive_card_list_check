/** アユンダモード（イベント / hBP10-086） */
export default {
  number: 'hBP10-086',
  support: {
    oncePerTurn: true,
    canUse(ctx) {
      if (!ctx.nameIs(ctx.player.oshi, 'アユンダ・リス')) return false;
      if (ctx.oncePerTurnUsed('hBP10-086:アユンダモード')) return false;
      const canArch = ctx.hasCards('archive', { not: { kind: 'cheer' } }, 'opp');
      const canTool = ctx.holomems('opp').some((e) => ctx.hasAttachment(e.holomem, { supportType: 'ツール' }));
      return canArch || canTool;
    },
    *run(ctx) {
      if (ctx.oncePerTurnUsed('hBP10-086:アユンダモード')) return;
      ctx.markOncePerTurn('hBP10-086:アユンダモード');
      yield* ctx.chooseMode([
        {
          label: '相手のアーカイブの非エール1枚を相手のデッキの下に戻す',
          canUse: (c) => c.hasCards('archive', { not: { kind: 'cheer' } }, 'opp'),
          *run(c) {
            yield* c.returnCardsToDeck({
              from: 'archive',
              side: 'opp',
              match: { not: { kind: 'cheer' } },
              count: 1,
              dest: 'bottom',
              order: false,
            });
          },
        },
        {
          label: '相手は自身のステージのツール1枚をアーカイブする',
          canUse: (c) => c.holomems('opp').some((e) => c.hasAttachment(e.holomem, { supportType: 'ツール' })),
          *run(c) {
            yield* c.archiveOppAttachment({ match: { supportType: 'ツール' }, chooser: 'opp' });
          },
        },
      ], { title: 'アユンダモード：能力を1つ選択' });
    },
  },
  ai: { roleTags: ['disrupt'], playValue: 65, synergyWith: { names: ['アユンダ・リス'] } },
};
