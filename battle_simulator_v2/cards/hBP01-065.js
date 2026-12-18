/** 小鳥遊キアラ (hBP01-065) 赤・1st */
export default {
  number: 'hBP01-065',
  ai: { roleTags: ['search'] },
  bloomEffect: {
    name: "Let's do this!!!!",
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 3,
        pick: 1,
        // Q368: 見た3枚にホロメンがあっても手札に加えず3枚すべてアーカイブできる
        upTo: true,
        match: { kind: 'holomen' },
        dest: 'hand',
        rest: 'archive',
        title: '手札に加えるホロメンを選択（加えなくてもよい）',
        skipLabel: '加えない（すべてアーカイブ）',
      });
    },
  },
};
