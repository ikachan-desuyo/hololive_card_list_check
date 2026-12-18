/** さくらみこ 1st（hBP10-040） */
export default {
  number: 'hBP10-040',
  arts: {
    'これがみことみんなの絆にぇ！': {
      *run(ctx) {
        yield* ctx.searchDeckToHand({
          match: { name: ['金時', 'マグチ', 'みこだにぇー', '35P'] },
          count: 2,
          upTo: true,
        });
      },
    },
  },
  ai: { roleTags: ['search'], synergyWith: { names: ['さくらみこ', '金時', 'マグチ', 'みこだにぇー', '35P'] } },
};
