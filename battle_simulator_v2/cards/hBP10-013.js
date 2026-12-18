/** 獅白ぼたん 2nd（hBP10-013） */
export default {
  number: 'hBP10-013',
  arts: {
    'どんどん行こうか': {
      *run(ctx) {
        const self = ctx.sourceHolomem;
        ctx.addTurnModifier({
          kind: 'reArts',
          diffName: true,
          ownerIdx: ctx.playerIdx,
          targetUids: self?.uid != null ? [self.uid] : undefined,
          match: (h) => h === self,
          description: 'どんどん行こうか（異なるアーツ名をもう1回）',
        });
      },
    },
    'ずっと、ぼターン！': {
      dmgBonus(ctx) {
        const n = ctx.player.artsUsedCountThisTurn || 0;
        return n === 4 ? 70 : (n === 3 ? 50 : 0);
      },
      *run(ctx) {
        if ((ctx.player.artsUsedCountThisTurn || 0) === 4) {
          ctx.millToHoloPower(1);
        }
      },
    },
  },
  ai: { roleTags: ['finisher', 'comboPiece'], synergyWith: { names: ['獅白ぼたん'] } },
};
