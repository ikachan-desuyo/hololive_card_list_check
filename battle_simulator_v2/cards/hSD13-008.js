/** ジジ・ムリン (hSD13-008) 黄・Debut・HP100 */
export default {
  number: 'hSD13-008',
  collabEffect: {
    name: 'For Justice! -GG-',
    *run(ctx) {
      yield* ctx.sendCheerFromArchive({ target: { tag: 'Justice' }, count: 1, title: '#Justiceホロメンに送るエールをアーカイブから選択' });
    },
  },
};
