/**
 * STAR STAR☆T (hEB01-032) サポート・イベント・LIMITED
 *
 * このカードは、自分の推しホロメンが〈ときのそら〉なら、自分が先攻で最初のターンでも使える。
 * 自分のデッキを3枚引き、手札1枚をデッキの下に戻す。
 */
export default {
  number: 'hEB01-032',
  support: {
    canUse(ctx) {
      return ctx.player.deck.length > 0 || ctx.player.hand.some((c) => c !== ctx.sourceCard);
    },
    allowFirstTurn(ctx) {
      return !!ctx.player.oshi && ctx.nameIs(ctx.player.oshi, 'ときのそら');
    },
    *run(ctx) {
      ctx.draw(3);
      if (ctx.player.hand.length === 0) return;
      yield* ctx.returnCardsToDeck({
        from: 'hand',
        count: 1,
        dest: 'bottom',
        order: false,
        optional: false,
        title: 'デッキの下に戻す手札を1枚選択',
      });
    },
  },
  ai: {
    playValue: ({ player }) => (player.deck.length >= 3 ? 72 : 20),
    roleTags: ['draw'],
    synergyWith: { names: ['ときのそら'] },
  },
};
