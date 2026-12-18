/** ゲーミングパソコン (hBP01-103) サポート・アイテム・LIMITED */
export default {
  number: 'hBP01-103',
  ai: {
    roleTags: ['search'],
    supportValue({ engine, player }) {
      const oshiColor = player.oshi?.color;
      if (!oshiColor || player.holoPower.length < 1) return 0;
      const hits = player.deck.some((c) =>
        c.kind === 'holomen'
        && (engine._hasBloomLevel(c, 'Debut') || engine._hasBloomLevel(c, '1st'))
        && !c.buzz
        && engine._hasColorCard(c, oshiColor));
      return hits ? 24 : 0;
    },
  },
  support: {
    canUse(ctx) { return ctx.player.holoPower.length >= 1 && !!ctx.player.oshi?.color; },
    *run(ctx) {
      const paid = yield* ctx.payCost({ type: 'holoPower', count: 1 });
      if (!paid.paid) return;
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', buzz: false, level: ['Debut', '1st'], sameColorAs: 'oshi' },
        title: '手札に加える推し同色のBuzz以外のDebut/1stホロメンを選択',
      });
    },
  },
};
