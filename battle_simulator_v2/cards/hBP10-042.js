/** モココ・アビスガード 2nd（hBP10-042） */
export default {
  number: 'hBP10-042',
  bloomEffect: {
    name: 'モココたちはいつも一緒！',
    *run(ctx) {
      yield* ctx.recoverArchiveToHand({
        match: { kind: 'holomen', tag: 'Advent', sameNameAs: 'oshi' },
        min: 1,
        max: 2,
        optional: false,
      });
    },
  },
  arts: {
    'シンクロドロー': {
      *run(ctx) {
        if (ctx.findHolomems('self', { zone: 'center', sameNameAs: 'oshi' }).length > 0) {
          ctx.draw(1);
        }
      },
    },
  },
  ai: { roleTags: ['recycle', 'draw'], synergyWith: { names: ['モココ・アビスガード', 'FUWAMOCO'], tags: ['Advent'] } },
};
