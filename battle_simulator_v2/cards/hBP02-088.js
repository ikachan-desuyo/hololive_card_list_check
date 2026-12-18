/** 森カリオペの鎌 (hBP02-088) サポート・ツール */
export default {
  number: 'hBP02-088',
  ai: { synergyWith: { names: ['森カリオペ'] } },
  attached: {
    artsPlus() { return 10; },
  },
  triggers: {
    *onAttach(ctx) {
      if (ctx.fromZone !== 'hand') return;
      const host = ctx.sourceHolomem;
      if (!host?.stack?.[0] || !ctx.nameIs(host.stack[0], '森カリオペ')) return;
      if (!ctx.isBloomLevel(host, '1st') && !ctx.isBloomLevel(host, '2nd')) return;
      if (ctx.player.deck.length === 0) return;
      yield* ctx.revealTopDeckAndProcess({
        count: 1,
        useRevealBonus: false,
        match: () => true,
        dest: 'archive',
        rest: 'archive',
      });
    },
  },
};
