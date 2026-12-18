/** パヴォリア・レイネ (hBP02-019) 緑・Debut */
export default {
  number: 'hBP02-019',
  ai: { roleTags: ['ramp'] },
  collabEffect: {
    name: '友達をHALUにさせる方法',
    *run(ctx) {
      yield* ctx.sendCheerFromArchive({
        optional: true,
        title: 'アーカイブから送るエールを選択（任意）',
      });
    },
  },
};
