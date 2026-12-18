/** アイラニ・イオフィフティーン (hBP01-055) 緑・2nd */
export default {
  number: 'hBP01-055',
  ai: { roleTags: ['ramp'], synergyWith: { tags: ['ID'] } },
  collabEffect: {
    name: 'AREA 15',
    *run(ctx) {
      yield* ctx.sendCheerFromArchive({
        target: { tag: 'ID' },
        min: 0,
        max: 3,
        eachTarget: true,
        optional: true,
        title: 'アーカイブから送るエールを選択（最大3人に1枚ずつ・任意）',
      });
    },
  },
  arts: {
    'リレーションスカイ': {
      dmgBonus(ctx) {
        return ctx.holomems('self', { tag: 'ID', excludeName: 'アイラニ・イオフィフティーン' }).length > 0 ? 50 : 0;
      },
    },
  },
};
