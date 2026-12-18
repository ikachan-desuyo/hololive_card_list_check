/** 一条莉々華 2nd（hBP10-064） */
export default {
  number: 'hBP10-064',
  triggers: {
    *onDown(ctx) {
      yield* ctx.recoverArchiveToHand({
        match: { name: '限界飯' },
        count: 1,
        optional: true,
      });
    },
  },
  arts: {
    '限界の先へ': {
      dmgBonus: (ctx) => 20 * ctx.countCards('archive', { name: '限界飯' }),
    },
  },
  ai: { roleTags: ['recycle', 'finisher'], synergyWith: { names: ['一条莉々華', '限界飯'] } },
};
