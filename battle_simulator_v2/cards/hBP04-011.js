/** 博衣こより (hBP04-011) 白・1st */
export default {
  number: 'hBP04-011',
  ai: { roleTags: ['recycle'], synergyWith: { names: ['こよりの助手くん', '博衣こより'] } },
  arts: {
    '助手くんっ見ててね！': {
      *run(ctx) {
        yield* ctx.recoverArchiveToAttach({
          match: { name: 'こよりの助手くん' },
          target: { excludeSelf: true, name: '博衣こより' },
          count: 1,
          optional: true,
          triggerAttach: true,
          title: '付ける〈こよりの助手くん〉を選択（任意）',
        });
      },
    },
  },
};
