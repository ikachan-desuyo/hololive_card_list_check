/** 綺々羅々ヴィヴィ Buzz 1st（hBP10-068） */
export default {
  number: 'hBP10-068',
  bloomEffect: {
    name: 'お金取るで？',
    *run(ctx) {
      const key = 'hBP10-068:bloom:お金取るで？';
      if (ctx.oncePerTurnUsed(key)) return;
      const rec = yield* ctx.recoverArchiveToHand({
        match: { kind: 'holomen', allTags: ['FLOW', 'GLOW'] },
        count: 1,
        optional: true,
      });
      if (rec.length > 0) {
        ctx.markOncePerTurn(key);
        ctx.draw(1, { side: 'opp' });
      }
    },
  },
  arts: {
    'やーらし！': {
      dmgBonus: (ctx) => (ctx.opponent.hand.length >= 7 ? 50 : 0),
    },
  },
  ai: { roleTags: ['recycle', 'finisher'], synergyWith: { names: ['綺々羅々ヴィヴィ'], tags: ['FLOW', 'GLOW'] }, bloomValue: ({ engine, idx, player }) => (!engine.state.modifiers.some((m) => m.kind === 'oncePerTurnUsed' && m.key === 'hBP10-068:bloom:お金取るで？' && m.ownerIdx === idx) && player.archive.some((c) => c.kind === 'holomen' && (c.tags || []).includes('FLOW') && (c.tags || []).includes('GLOW')) ? 32 : 0), },
};
