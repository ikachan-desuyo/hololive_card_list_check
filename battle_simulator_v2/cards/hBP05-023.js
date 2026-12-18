/** アイラニ・イオフィフティーン (hBP05-023) 緑・2nd */
export default {
  number: 'hBP05-023',
  ai: { roleTags: ['ramp', 'finisher'], synergyWith: { names: ['アイラニ・イオフィフティーン'], tags: ['ID1期生'] } },
  triggers: {
    *onOpponentDown(ctx) {
      yield* ctx.sendCheerFromArchive({
        target: { tag: 'ID1期生' },
        count: 1,
        optional: true,
        title: 'アーカイブから送るエールを選択（任意）',
      });
    },
  },
  arts: {
    'リレーションガーデン': {
      dmgBonus(ctx) {
        if (!ctx.inSourceZone('center') || !ctx.nameIs(ctx.player.oshi, 'アイラニ・イオフィフティーン')) return 0;
        const total = ctx.holomems('self').reduce((s, e) => s + e.holomem.cheers.length, 0);
        return Math.floor(total / 3) * 20;
      },
    },
  },
};
