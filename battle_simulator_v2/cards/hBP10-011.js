/** 獅白ぼたん 1st（hBP10-011） */
export default {
  number: 'hBP10-011',
  collabEffect: {
    name: '争え…',
    *run(ctx) {
      yield* ctx.searchDeckToAttach({
        match: { name: '獅白ぼたんのアケコン' },
        target: { name: '獅白ぼたん' },
        count: 1,
      });
    },
  },
  arts: {
    '連打！': {
      *run(ctx) {
        const self = ctx.sourceHolomem;
        const key = `hBP10-011:reArts:${self?.uid ?? 'x'}`;
        if (ctx.oncePerTurnUsed(key)) return;
        ctx.markOncePerTurn(key);
        ctx.addTurnModifier({
          kind: 'reArts',
          ownerIdx: ctx.playerIdx,
          targetUids: self?.uid != null ? [self.uid] : undefined,
          match: (h) => h === self,
          description: '連打！（同じアーツをもう1回）',
        });
      },
    },
  },
  ai: { roleTags: ['search', 'comboPiece'], synergyWith: { names: ['獅白ぼたん', '獅白ぼたんのアケコン'] } },
};
