/** 癒月ちょこ (hBP05-052) 紫・Debut */
export default {
  number: 'hBP05-052',
  ai: { roleTags: ['removal'] },
  collabEffect: {
    name: '秘密の保健室',
    *run(ctx) {
      if (!ctx.hasCards('archive', { supportType: 'イベント' })) return;
      yield* ctx.dealSpecialDamageTo({ target: { zone: 'center' }, side: 'opp', amount: 10, select: 'unique' });
    },
  },
};
