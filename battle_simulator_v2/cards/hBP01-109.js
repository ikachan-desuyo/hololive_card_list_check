/** 月と兎の物語 (hBP01-109) サポート・イベント・LIMITED */
export default {
  number: 'hBP01-109',
  ai: {
    roleTags: ['search', 'draw'],
    synergyWith: { names: ['兎田ぺこら', 'ムーナ・ホシノヴァ'] },
    supportValue({ engine, idx, player }) {
      if (player.hand.length - 1 > 6 || player.deck.length === 0) return 0;
      const myIdx = idx ?? engine.state.players.indexOf(player);
      const knownTop = (engine.state.knowledge?.viewers?.[myIdx]?.zones?.[myIdx]?.deckTop || []).slice(0, 4);
      const knownHits = knownTop.filter((num) => {
        const c = num ? engine.cardLibrary?.getByNumber?.(num) : null;
        return c?.kind === 'holomen' && (engine._nameIs(c, '兎田ぺこら') || engine._nameIs(c, 'ムーナ・ホシノヴァ'));
      }).length;
      const lookN = Math.min(4, player.deck.length);
      const unknown = Math.max(0, lookN - knownTop.slice(0, lookN).filter(Boolean).length);
      const stageMatch = engine._stageHolomems(player).some((h) => engine._nameIs(h.stack[0], '兎田ぺこら') || engine._nameIs(h.stack[0], 'ムーナ・ホシノヴァ'));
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
        match: { kind: 'holomen', name: ['兎田ぺこら', 'ムーナ・ホシノヴァ'] },
        dest: 'hand',
        rest: 'bottom',
        orderRest: true,
        title: '手札に加える〈兎田ぺこら〉/〈ムーナ・ホシノヴァ〉を選択（任意）',
      });
    },
  },
};
