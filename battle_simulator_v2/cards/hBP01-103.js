/** ゲーミングパソコン (hBP01-103) サポート・アイテム・LIMITED */
export default {
  number: 'hBP01-103',
  ai: {
    roleTags: ['search'],
    supportValue({ player }) {
      if (!player.oshi?.color || player.holoPower.length < 1 || player.deck.length === 0) return 0;
      return 22;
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
