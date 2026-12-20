/** 輪堂千速 Buzz 1st（hBP10-032） */
export default {
  number: 'hBP10-032',
  bloomEffect: {
    name: 'FLOW GLOWとしての本懐',
    *run(ctx) {
      const downedFG = (ctx.player.downedCardsLastOppTurn || [])
        .some((c) => ctx.hasTag(c, 'FLOW') && ctx.hasTag(c, 'GLOW'));
      if (!downedFG) return;
      yield* ctx.bloomFromZone({
        from: 'hand',
        target: { allTags: ['FLOW', 'GLOW'], level: 'Debut', placedThisTurn: true },
        ignorePlacedThisTurn: true,
        optional: true,
      });
    },
  },
  arts: {
    'みんな、飛ばしていくよ！': {
      *run(ctx) {
        if (ctx.player.cheerDeck.length === 0) return;
        const entry = yield ctx.chooseHolomem({
          side: 'self',
          filter: { allTags: ['FLOW', 'GLOW'], bloomedThisTurn: true },
          title: 'エールを送る今ターンBloomした#FLOW GLOWホロメンを選択',
        });
        if (entry) ctx.sendCheersFromCheerDeckTop(entry.holomem, { count: 1 });
      },
    },
  },
  ai: { roleTags: ['ramp', 'comboPiece'], synergyWith: { tags: ['FLOW', 'GLOW'] }, bloomValue: ({ player }) => ((player.downedCardsLastOppTurn || []).some((c) => (c.tags || []).includes('FLOW') && (c.tags || []).includes('GLOW')) ? 36 : 0), },
};
