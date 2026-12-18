/** 大空スバル (hBP06-079) 黄・1st */
export default {
  number: 'hBP06-079',
  ai: { roleTags: ['ramp'] },
  collabEffect: {
    name: 'Subaru Duck Dance',
    *run(ctx) {
      yield* ctx.sendCheerFromArchive({
        target: { self: true },
        count: 1,
        optional: true,
        title: 'このホロメンに送るエールをアーカイブから選択',
      });
    },
  },
};
