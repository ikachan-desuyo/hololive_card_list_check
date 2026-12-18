/**
 * クマリン (hEB01-026) サポート・イベント・LIMITED
 *
 * このカードは、自分の推しホロメンが〈宝鐘マリン〉でなければ使えない。
 * 自分のデッキを2枚引く。その後、自分の手札の〈宝鐘マリン〉1枚を公開し、
 * デッキの下に戻せる。戻したなら、自分のデッキを2枚引く。
 */
export default {
  number: 'hEB01-026',
  support: {
    canUse(ctx) {
      if (!ctx.player.oshi || !ctx.nameIs(ctx.player.oshi, '宝鐘マリン')) return false;
      return ctx.player.deck.length > 0 || ctx.player.hand.some((c) => c !== ctx.sourceCard && ctx.nameIs(c, '宝鐘マリン'));
    },
    *run(ctx) {
      ctx.draw(2);
      const returned = yield* ctx.returnCardsToDeck({
        from: 'hand',
        match: { name: '宝鐘マリン' },
        min: 0,
        max: 1,
        dest: 'bottom',
        order: false,
        reveal: true,
        optional: true,
        title: 'デッキの下に戻す〈宝鐘マリン〉を選択（戻したら2枚ドロー）',
      });
      if (returned.length === 1) ctx.draw(2);
    },
  },
  ai: {
    playValue: ({ engine, player }) => (player.hand.some((c) => engine._nameIs(c, '宝鐘マリン')) ? 75 : 50),
    confirmValue: 1,
    roleTags: ['draw'],
    synergyWith: { names: ['宝鐘マリン'] },
  },
};
