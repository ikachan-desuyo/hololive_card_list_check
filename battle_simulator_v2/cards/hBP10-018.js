/** IRyS 2nd（hBP10-018） */
export default {
  number: 'hBP10-018',
  collabEffect: {
    name: '響き渡る凱歌',
    *run(ctx) {
      if (ctx.nameIs(ctx.player.oshi, 'IRyS')) {
        ctx.millToHoloPower(2);
      }
      const take = Math.min(2, ctx.player.holoPower.length);
      yield* ctx.lookHoloPowerAndPick({
        min: take,
        max: take,
        reveal: false,
        shuffle: true,
        dest: 'hand',
        title: 'ホロパワーから手札に加えるカードを選択',
      });
    },
  },
  arts: {
    '天使の加護、悪魔の気まぐれ': {
      *run(ctx) {
        yield* ctx.recoverArchiveToAttach({
          match: { supportType: ['マスコット', 'ファン'] },
          target: { name: 'IRyS' },
          count: 2,
          distribute: true,
          optional: true,
        });
      },
    },
  },
  ai: { roleTags: ['draw', 'recycle'], synergyWith: { names: ['IRyS'] } },
};
