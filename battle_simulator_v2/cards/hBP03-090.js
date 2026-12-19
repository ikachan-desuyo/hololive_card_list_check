/** ホロライブ言えるかな？ (hBP03-090) サポート・イベント */
export default {
  number: 'hBP03-090',
  ai: {
    roleTags: ['search', 'draw'],
    supportValue({ engine, idx, player }) {
      if (player.deck.length === 0) return 0;
      const myIdx = idx ?? engine.state.players.indexOf(player);
      const knownTop = (engine.state.knowledge?.viewers?.[myIdx]?.zones?.[myIdx]?.deckTop || []).slice(0, 4);
      const knownHits = knownTop.filter((num) => {
        const c = num ? engine.cardLibrary?.getByNumber?.(num) : null;
        return c?.kind === 'holomen' && engine._hasBloomLevel(c, 'Debut');
      }).length;
      if (knownHits > 0) return Math.min(26, 14 + knownHits * 4);
      return engine._stageCount(player) < 4 ? 20 : 12;
    },
  },
  support: {
    canUse(ctx) { return ctx.player.deck.length > 0; },
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 4,
        max: 4,
        upTo: true,
        match: { kind: 'holomen', level: 'Debut' },
        dest: 'hand',
        rest: 'bottom',
        orderRest: true,
        title: '手札に加える Debut ホロメンを選択（任意・好きな枚数）',
      });
    },
  },
};
