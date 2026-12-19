/** ゴージャスパソコン (hBP03-084) サポート・アイテム・LIMITED */
export default {
  number: 'hBP03-084',
  ai: {
    roleTags: ['search'],
    supportValue({ player }) {
      if (!player.oshi?.color || player.holoPower.length < 1 || player.deck.length === 0) return 0;
      return 22;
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
