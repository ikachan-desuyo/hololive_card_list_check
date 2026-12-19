/** ホロライブ インドネシア2期生 (hBP02-081) サポート・イベント・LIMITED */
export default {
  number: 'hBP02-081',
  ai: {
    roleTags: ['search', 'draw'],
    synergyWith: { tags: ['ID2期生'] },
    supportValue({ engine, idx, player }) {
      if (player.hand.length - 1 > 6 || player.deck.length === 0) return 0;
      const myIdx = idx ?? engine.state.players.indexOf(player);
      const knownTop = (engine.state.knowledge?.viewers?.[myIdx]?.zones?.[myIdx]?.deckTop || []).slice(0, 4);
      const knownHits = knownTop.filter((num) => {
        const c = num ? engine.cardLibrary?.getByNumber?.(num) : null;
        return c?.kind === 'holomen' && (c.tags || []).includes('ID2期生');
      }).length;
      const lookN = Math.min(4, player.deck.length);
      const unknown = Math.max(0, lookN - knownTop.slice(0, lookN).filter(Boolean).length);
      const stageMatch = engine._stageHolomems(player).some((h) => (h.stack[0].tags || []).includes('ID2期生'));
      if (knownHits > 0) return Math.min(30, 18 + knownHits * 4);
      if (unknown === 0) return 4;
      return stageMatch ? 20 + Math.min(4, unknown) : 14;
    },
  },
  support: {
    canUse(ctx) { return ctx.player.hand.filter((c) => c !== ctx.sourceCard).length <= 6 && ctx.player.deck.length > 0; },
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 4,
        max: 4,
        upTo: true,
        match: { kind: 'holomen', tag: 'ID2期生' },
        dest: 'hand',
        rest: 'bottom',
        orderRest: true,
        title: '手札に加える #ID2期生 のホロメンを選択（任意・好きな枚数）',
      });
    },
  },
};
