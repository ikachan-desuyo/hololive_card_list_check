/** サブパソコン (hSD01-018) サポート・アイテム */
export default {
  number: 'hSD01-018',
  ai: {
    freePlay: true,
    keepValue: 55,
    discardCost: -30,
    roleTags: ['search'],
    supportValue({ engine, idx, player }) {
      if (player.deck.length === 0) return 0;
      const myIdx = idx ?? engine.state.players.indexOf(player);
      const lookN = Math.min(5, player.deck.length);
      const knownTop = (engine.state.knowledge?.viewers?.[myIdx]?.zones?.[myIdx]?.deckTop || []).slice(0, lookN);
      const knownLimited = knownTop.some((num) => {
        const c = num ? engine.cardLibrary?.getByNumber?.(num) : null;
        return c?.kind === 'support' && c.limited;
      });
      if (knownLimited) return 26;
      const unknown = Math.max(0, lookN - knownTop.filter(Boolean).length);
      if (unknown === 0) return 6;
      // 公開情報ベースの期待価値（既知の上5枚以外からLIMITEDを引く期待値。手札のLIMITED有無で調整）
      const hasLimitedInHand = player.hand.some((c) => c.kind === 'support' && c.limited);
      return (hasLimitedInHand ? 14 : 20) + Math.min(4, unknown);
    },
  },
  support: {
    canUse: (ctx) => ctx.player.deck.length > 0,
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 5, pick: 1, upTo: true,
        match: { kind: 'support', limited: true },
        dest: 'hand', rest: 'bottom', orderRest: true,
        title: '手札に加えるLIMITEDのサポートカードを選択',
      });
    },
  },
};
