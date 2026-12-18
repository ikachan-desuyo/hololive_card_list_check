/** アキ・ローゼンタール (hBP05-026) 緑・1st */
export default {
  number: 'hBP05-026',
  ai: { roleTags: ['recycle'], synergyWith: { names: ['石の斧', 'アキ・ローゼンタール'] } },
  collabEffect: {
    name: 'トワイライトリゾート',
    *run(ctx) {
      yield* ctx.recoverArchiveToAttach({
        match: { name: '石の斧' },
        target: { name: 'アキ・ローゼンタール' },
        count: 1,
        optional: true,
        triggerAttach: false,
        title: '付ける〈石の斧〉を選択（任意）',
      });
    },
  },
};
