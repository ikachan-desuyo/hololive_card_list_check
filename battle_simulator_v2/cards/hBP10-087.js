/** 言えぬ（イベント LIMITED / hBP10-087） */
export default {
  number: 'hBP10-087',
  support: {
    canUse(ctx) {
      if (ctx.hasCards('archive', { supportType: 'ファン' }) && ctx.holomems('self').length > 0) return true;
      const fanCount = ctx.holomems('self')
        .reduce((s, e) => s + (e.holomem.attachments || []).filter((a) => a.supportType === 'ファン').length, 0);
      return fanCount >= 3 && !!ctx.opponent.center;
    },
    *run(ctx) {
      yield* ctx.recoverArchiveToAttach({
        match: { supportType: 'ファン' },
        min: 1,
        max: 2,
        distribute: true,
        optional: false,
      });
      const fanCount = ctx.holomems('self')
        .reduce((s, e) => s + (e.holomem.attachments || []).filter((a) => a.supportType === 'ファン').length, 0);
      if (fanCount >= 3) {
        yield* ctx.dealSpecialDamageTo({ target: { zone: 'center' }, amount: 50, select: 'unique' });
      }
    },
  },
  ai: { roleTags: ['recycle', 'removal'], playValue: 75 },
};
