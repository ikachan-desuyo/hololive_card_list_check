/** アキ・ローゼンタール（推し / hBP10-003） */
export default {
  number: 'hBP10-003',
  oshiSkill: {
    cost: 2,
    aiSkip: (engine, idx) => engine.state.players[idx].deck.length === 0,
    ai: {
      value: ({ player }) => (!player.usedSpOshiSkillThisGame && player.holoPower.length < 5 && player.hand.some((c) => c.supportType === 'ツール' && (c.tags || []).includes('恐竜')) ? -10 : 28),
    },
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { supportType: 'ツール', tag: '恐竜' },
        count: 2,
        upTo: true,
        distinctBy: 'name',
      });
    },
  },
  spOshiSkill: {
    cost: 3,
    canUse: () => true,
    aiSkip(engine, idx) {
      const c = engine.state.players[idx].center;
      if (!c || !engine._hasBloomLevel(c, '2nd') || !engine._nameIs(c.stack[0], 'アキ・ローゼンタール')) return true;
      const opp = engine.state.players[1 - idx];
      return ![opp.center, opp.collab].some((h) => h && !(h.attachments || []).some((a) => a.supportType === 'ツール' && (a.tags || []).includes('恐竜')));
    },
    ai: {
      value({ engine, player, opp }) {
        const noDino = (h) => h && !(h.attachments || []).some((a) => a.supportType === 'ツール' && (a.tags || []).includes('恐竜'));
        const oppHits = [opp.center, opp.collab].filter(noDino).length;
        const selfHits = [player.center, player.collab].filter(noDino).length;
        if (oppHits === 0) return -20;
        return oppHits > selfHits ? 55 : 22;
      },
    },
    *run(ctx) {
      const c = ctx.player.center;
      if (!c || !ctx.isBloomLevel(c, '2nd') || !ctx.nameIs(c.stack[0], 'アキ・ローゼンタール')) return;
      yield* ctx.dealSpecialDamageTo({
        side: 'both',
        target: {
          zone: ['center', 'collab'],
          not: { hasAttachment: { supportType: 'ツール', tag: '恐竜' } },
        },
        amount: 100,
        noLifeOnDown: true,
      });
    },
  },
  ai: {
    roleTags: ['search', 'removal', 'finisher'],
    synergyWith: { names: ['アキ・ローゼンタール'], tags: ['恐竜'] },
  },
};
