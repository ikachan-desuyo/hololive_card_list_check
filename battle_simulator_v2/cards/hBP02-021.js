/** パヴォリア・レイネ (hBP02-021) 緑・1st */
export default {
  number: 'hBP02-021',
  ai: { roleTags: ['ramp'], bloomValue: ({ engine, idx, player }) => (engine._effectContext(idx).ownStageCheerColors().length > 0 && engine._stageHolomems(player).some((h) => (h.damage || 0) > 0) ? 22 : 0), },
  bloomEffect: {
    name: '心を込めて歌って、踊ります。',
    *run(ctx) {
      const colors = ctx.ownStageCheerColors();
      if (colors.length === 0) return;
      const amount = colors.length * 10;
      const target = yield ctx.chooseHolomem({
        side: 'self',
        title: `HPを${amount}回復するホロメンを選択（エール${colors.length}色）`,
      });
      if (target) ctx.heal(target.holomem, amount);
    },
  },
  arts: {
    'だから見ててね！大好き！': {
      *run(ctx) {
        yield* ctx.sendCheerFromArchive({
          optional: true,
          title: 'アーカイブから送るエールを選択（任意）',
        });
      },
    },
  },
};
