/** 獅白ぼたん Debut（hBP10-008） */
export default {
  number: 'hBP10-008',
  collabEffect: {
    name: 'ｽﾃﾝﾊﾞｰｲ',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      yield* ctx.searchDeckToHandEach({
        specs: [
          { match: { kind: 'holomen', level: '1st', name: '獅白ぼたん' }, title: '1st〈獅白ぼたん〉を選択' },
          { match: { name: '獅白ぼたんのアケコン' }, title: '〈獅白ぼたんのアケコン〉を選択' },
        ],
      });
    },
  },
  arts: {
    'さすしし': {
      *run(ctx) {
        yield* ctx.moveCheers({
          from: { self: true },
          to: { excludeSelf: true },
          count: 1,
          optional: true,
        });
      },
    },
  },
  ai: { roleTags: ['search', 'ramp'], synergyWith: { names: ['獅白ぼたん', '獅白ぼたんのアケコン'] } },
};
