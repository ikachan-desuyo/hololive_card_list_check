/** 獅白ぼたん Debut（hBP10-007） */
export default {
  number: 'hBP10-007',
  arts: {
    'もう一発！': {
      *run(ctx) {
        if (!ctx.inSourceZone('center')) return;
        const self = ctx.sourceHolomem;
        const key = `hBP10-007:reArts:${self?.uid ?? 'x'}`;
        if (ctx.oncePerTurnUsed(key)) return;
        ctx.markOncePerTurn(key);
        ctx.addTurnModifier({
          kind: 'reArts',
          ownerIdx: ctx.playerIdx,
          targetUids: self?.uid != null ? [self.uid] : undefined,
          match: (h) => h === self,
          description: 'もう一発！（同じアーツをもう1回）',
        });
      },
    },
  },
  ai: { roleTags: ['comboPiece'], synergyWith: { names: ['獅白ぼたん'] } },
};
