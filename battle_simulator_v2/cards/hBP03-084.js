/** ゴージャスパソコン (hBP03-084) サポート・アイテム・LIMITED */
export default {
  number: 'hBP03-084',
  ai: {
    roleTags: ['search'],
    supportValue({ engine, player }) {
      const oshi = player.oshi;
      if (!oshi?.color || player.holoPower.length < 1) return 0;
      const hits = player.deck.some((c) =>
        c.kind === 'holomen' && engine._hasBloomLevel(c, '1st') && engine._hasColorCard(c, oshi.color));
      return hits ? 24 : 0;
    },
  },
  support: {
    canUse(ctx) {
      return ctx.player.holoPower.length >= 1 && !!ctx.player.oshi?.color && ctx.player.deck.length >= 1;
    },
    *run(ctx) {
      const paid = yield* ctx.payCost({ type: 'holoPower', count: 1 });
      if (!paid.paid) return;
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', level: '1st', sameColorAs: 'oshi' },
        title: '手札に加える推しと同色の1stホロメンを選択',
      });
    },
  },
};
