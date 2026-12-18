/** アイラニ・イオフィフティーン (hBP05-021) 緑・1st */
export default {
  number: 'hBP05-021',
  ai: { roleTags: ['ramp'] },
  bloomEffect: {
    name: 'Hello beb!',
    *run(ctx) {
      if (!ctx.sourceHolomem) return;
      yield* ctx.sendCheerFromArchive({
        target: { self: true },
        count: 1,
        optional: true,
        title: 'このホロメンに送るエールを選択（アーカイブ・任意）',
      });
    },
  },
};
