/** 大空スバル 2nd（hBP10-014） */
export default {
  number: 'hBP10-014',
  collabEffect: {
    name: '国際部からの応援',
    *run(ctx) {
      if (ctx.findHolomems('self', { name: 'ハコス・ベールズ' }).length === 0) return;
      const self = ctx.sourceHolomem;
      ctx.addTurnModifier({
        kind: 'artsCostDelta',
        color: '無色',
        delta: -1,
        ownerIdx: ctx.playerIdx,
        targetUids: self?.uid != null ? [self.uid] : undefined,
        match: (h) => h === self,
        description: '国際部からの応援（必要無色-1）',
      });
    },
  },
  arts: {
    'スバルの底力なめんじゃねえ！': {
      dmgBonus: (ctx) => (ctx.findHolomems('self', { name: '大空スバル' }).length >= 4 ? 70 : 0),
    },
  },
  ai: { roleTags: ['finisher'], synergyWith: { names: ['大空スバル', 'ハコス・ベールズ'] }, collabValue: ({ engine, player }) => (engine._stageHolomems(player).some((h) => engine._nameIs(h.stack[0], 'ハコス・ベールズ')) ? 26 : 0), },
};
