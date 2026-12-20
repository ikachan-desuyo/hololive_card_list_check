/** 森カリオペ (hSD18-005) 紫・Debut・HP100 */
export default {
  number: 'hSD18-005',
  ai: { collabValue: ({ engine, player, opp }) => (opp.center && engine._stageHolomems(player).some((h) => (h.attachments || []).some((a) => a.supportType === 'ツール')) ? 20 : 0) },
  collabEffect: {
    name: '死神式ストレッチ',
    *run(ctx) {
      if (ctx.findHolomems('self', { hasAttachment: { supportType: 'ツール' } }).length === 0) return;
      yield* ctx.dealSpecialDamageTo({ target: { zone: 'center' }, select: 'unique', amount: 10 });
    },
  },
};
