/** フワワ・アビスガード (hBP03-043) 青・2nd */
export default {
  number: 'hBP03-043',
  ai: { roleTags: ['removal'], synergyWith: { names: ['FUWAMOCO', 'モココ・アビスガード'] } },
  arts: {
    '一緒に食べる？': {
      *run(ctx) {
        if (!ctx.inSourceZone('center') || !ctx.player.oshi || !ctx.nameIs(ctx.player.oshi, 'FUWAMOCO')) return;
        const moved = yield* ctx.moveCheers({
          from: { self: true },
          to: { name: 'モココ・アビスガード' },
          count: 1,
          optional: true,
          title: 'モココ・アビスガードに付け替えるエールを選択（任意）',
        });
        if (moved.length === 0) return;
        yield* ctx.dealSpecialDamageTo({ target: { zone: 'center' }, select: 'unique', amount: 50 });
      },
    },
  },
};
