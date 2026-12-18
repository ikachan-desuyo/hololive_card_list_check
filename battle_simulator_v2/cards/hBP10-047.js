/** 儒烏風亭らでん Debut（hBP10-047） */
export default {
  number: 'hBP10-047',
  collabEffect: {
    name: 'さて、お立ち会い',
    *run(ctx) {
      yield* ctx.lookHoloPowerAndPick({
        match: { kind: 'support', tag: '文化' },
        min: 0,
        max: 1,
        reveal: true,
        shuffle: true,
        dest: 'hand',
        title: 'ホロパワーから手札に加える#文化サポートを選択',
      });
      if (ctx.isFirstTurnGoingSecond()) ctx.draw(1);
    },
  },
  ai: { roleTags: ['search', 'draw'], synergyWith: { names: ['儒烏風亭らでん'], tags: ['文化', 'ReGLOSS'] } },
};
