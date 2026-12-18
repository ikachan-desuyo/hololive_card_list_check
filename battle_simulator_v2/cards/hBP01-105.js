/** ペンライト (hBP01-105) サポート・アイテム・LIMITED */
export default {
  number: 'hBP01-105',
  ai: {
    roleTags: ['ramp'],
    supportValue({ engine, player }) {
      if (player.holoPower.length < 1) return 0;
      if (player.cheerDeck.length === 0 || engine._stageHolomems(player).length === 0) return 0;
      return 22;
    },
  },
  support: {
    canUse(ctx) { return ctx.player.holoPower.length > 0; },
    *run(ctx) {
      const paid = yield* ctx.payCost({ type: 'holoPower', count: 1 });
      if (!paid.paid) return;
      const colorSource = yield ctx.chooseHolomem({
        side: 'self',
        title: '同色のエールを公開する基準にするホロメンを選択',
      });
      if (!colorSource) { ctx.shuffleCheerDeck(); return; }
      yield* ctx.searchCheerDeckAndSend({
        match: { kind: 'cheer', sameColorAs: colorSource },
        title: 'エールデッキから基準ホロメンと同色のエールを選択',
      });
    },
  },
};
