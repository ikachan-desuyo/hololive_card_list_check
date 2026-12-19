/** いろはにほへっと あやふぶみ (hSD02-012) サポート・イベント・LIMITED */
const TARGET_NAMES = ['白上フブキ', '大神ミオ', '百鬼あやめ'];

export default {
  number: 'hSD02-012',
  ai: {
    roleTags: ['search', 'draw'],
    supportValue({ engine, idx, player }) {
      if (player.hand.length - 1 > 6 || player.deck.length === 0) return 0;
      const myIdx = idx ?? engine.state.players.indexOf(player);
      const lookN = Math.min(4, player.deck.length);
      const knownTop = (engine.state.knowledge?.viewers?.[myIdx]?.zones?.[myIdx]?.deckTop || []).slice(0, lookN);
      const knownHits = knownTop.filter((num) => {
        const c = num ? engine.cardLibrary?.getByNumber?.(num) : null;
        return c?.kind === 'holomen' && TARGET_NAMES.some((n) => engine._nameIs(c, n));
      }).length;
      const unknown = Math.max(0, lookN - knownTop.filter(Boolean).length);
      const stageMatch = engine._stageHolomems(player).some((h) => TARGET_NAMES.some((n) => engine._nameIs(h.stack[0], n)));
      if (knownHits > 0) return Math.min(30, 16 + knownHits * 5);
      if (unknown === 0) return 4;
      return stageMatch ? 20 + Math.min(4, unknown) : 14;
    },
  },
  support: {
    canUse: (ctx) => ctx.player.hand.length - 1 <= 6 && ctx.player.deck.length > 0,
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 4, min: 0, max: 4, upTo: true,
        match: { kind: 'holomen', name: TARGET_NAMES },
        dest: 'hand', rest: 'bottom', orderRest: true,
        title: '手札に加えるホロメンを選択（〈白上フブキ〉/〈大神ミオ〉/〈百鬼あやめ〉・任意）',
      });
    },
  },
};
