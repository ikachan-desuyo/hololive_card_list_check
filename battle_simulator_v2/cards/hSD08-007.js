/** 角巻わため (hSD08-007) 黄・Debut・HP100 */
export default {
  number: 'hSD08-007',
  collabEffect: {
    name: 'みんなと夏祭り',
    *run(ctx) {
      yield* ctx.sendCheerFromArchive({ target: { level: '2nd', tag: '4期生' }, count: 1, optional: true, title: '#4期生の2ndホロメンに送るエールをアーカイブから選択' });
    },
  },
};
