/** 赤井はあと (hBP03-033) 赤・1st */
export default {
  number: 'hBP03-033',
  ai: { roleTags: ['removal'] },
  bloomEffect: {
    name: '全力でいくぞおおお！',
    *run(ctx) {
      const center = ctx.holomems('opp', { zone: 'center' })[0];
      if (!center) return;
      const hasTool = ctx.hasAttachment(center.holomem, { supportType: 'ツール' });
      yield* ctx.dealSpecialDamage(center, hasTool ? 30 : 10);
    },
  },
};
