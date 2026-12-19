/** パヴォリア・レイネ (hBP02-023) 緑・2nd */
export default {
  number: 'hBP02-023',
  ai: { roleTags: ['ramp'] },
  bloomEffect: {
    name: 'Kanjeng',
    *run(ctx) {
      yield* ctx.searchCheerDeckAndSend({
        match: { kind: 'cheer' },
        optional: false,
        title: 'エールデッキから送るエールを選択',
      });
    },
  },
  arts: {
    '孔雀の舞': {
      dmgBonus(ctx) {
        return ctx.ownStageCheerColors().length * 20;
      },
    },
  },
};
