/** 赤井はあと (hBP03-034) 赤・1st・Buzz */
export default {
  number: 'hBP03-034',
  ai: { roleTags: ['recycle', 'removal'], synergyWith: { tags: ['1期生'] } },
  bloomEffect: {
    name: 'もう1人のはあと',
    *run(ctx) {
      yield* ctx.recoverArchiveToHand({
        match: { kind: 'holomen', buzz: false, level: ['1st', '2nd'], tag: '1期生' },
        optional: true,
        title: '手札に戻す#1期生のBuzz以外[1st/2nd]ホロメンを選択（任意）',
      });
    },
  },
  arts: {
    'レッド オア ルージュ': {
      *run(ctx) {
        yield* ctx.rollDiceFlow({
          optional: true,
          title: 'サイコロを1回振りますか？',
          branches: [
            {
              test: (v) => v % 2 === 1,
              *run(c) {
                yield* c.dealSpecialDamageTo({ target: { zone: ['center', 'collab'] }, select: 'all', amount: 20 });
              },
            },
            {
              test: (v) => v % 2 === 0,
              run: (c) => c.addArtBonus(40, 'サイコロ偶数'),
            },
          ],
        });
      },
    },
  },
};
