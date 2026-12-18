/** サブパソコン (hSD01-018) サポート・アイテム */
export default {
  number: 'hSD01-018',
  ai: {
    freePlay: true,
    roleTags: ['search'],
    supportValue({ player }) {
      const hit = player.deck.slice(0, 5).some((c) => c.kind === 'support' && c.limited);
      return hit ? 20 : 6;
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
