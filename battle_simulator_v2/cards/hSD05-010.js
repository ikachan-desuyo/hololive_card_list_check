/** 儒烏風亭らでん (hSD05-010) 緑・Debut・HP80 */
export default {
  number: 'hSD05-010',
  arts: {
    'ちょいと一席': {
      *run(ctx) {
        yield* ctx.sendCheerFromArchive({ target: { tag: 'ReGLOSS' }, count: 1, optional: true, title: 'アーカイブから送るエールを選択（任意）' });
      },
    },
  },
};
