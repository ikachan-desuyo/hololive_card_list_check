/** 獅白ぼたん 2nd（hBP10-012） */
export default {
  number: 'hBP10-012',
  collabEffect: {
    name: 'ねぽらぼの絆',
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', tag: '5期生', level: '2nd' },
        count: 1,
      });
    },
  },
  arts: {
    'ラッシュ！': {
      *run(ctx) {
        const self = ctx.sourceHolomem;
        const key = `hBP10-012:reArts:${self?.uid ?? 'x'}`;
        if (ctx.oncePerTurnUsed(key)) return;
        ctx.markOncePerTurn(key);
        ctx.addTurnModifier({
          kind: 'reArts',
          ownerIdx: ctx.playerIdx,
          targetUids: self?.uid != null ? [self.uid] : undefined,
          match: (h) => h === self,
          description: 'ラッシュ！（同じアーツをもう1回）',
        });
      },
    },
  },
  ai: { roleTags: ['search', 'finisher'], synergyWith: { names: ['獅白ぼたん'], tags: ['5期生'] } },
};
