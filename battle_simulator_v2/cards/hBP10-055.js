/** フワワ・アビスガード 2nd（hBP10-055） */
export default {
  number: 'hBP10-055',
  bloomEffect: {
    name: 'フワワたちはいつも仲良し！',
    *run(ctx) {
      yield* ctx.sendCheerFromArchive({
        target: { tag: 'Advent', sameNameAs: 'oshi' },
        min: 1,
        max: 2,
        singleTarget: true,
        optional: true,
      });
    },
  },
  arts: {
    'シンクロアタック': {
      *run(ctx) {
        if (ctx.findHolomems('self', { zone: 'center', sameNameAs: 'oshi' }).length > 0) {
          yield* ctx.dealSpecialDamageTo({ target: null, amount: 30 });
        }
      },
    },
  },
  ai: { roleTags: ['ramp', 'removal'], synergyWith: { names: ['フワワ・アビスガード', 'FUWAMOCO'], tags: ['Advent'] } },
};
