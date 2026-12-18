/** アイラニ・イオフィフティーン (hSD01-012) 緑・Debut・HP70 */
export default {
  number: 'hSD01-012',
  collabEffect: {
    name: '一緒にお絵かき！',
    *run(ctx) {
      yield* ctx.sendCheerFromArchive({
        match: { kind: 'cheer', color: ['白', '緑'] },
        target: { zone: 'center' },
        count: 1,
        optional: true,
        title: 'センターに送る[白/緑]エールを選択（任意）',
      });
    },
  },
};
