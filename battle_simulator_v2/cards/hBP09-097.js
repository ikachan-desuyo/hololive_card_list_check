/**
 * コンビプレイ (hBP09-097) サポート・イベント・LIMITED
 * 自分のデッキを2枚引く。その後、自分のステージのエール1枚をエールデッキの下に戻し、
 * 自分のエールデッキから、エール1枚を自分のホロメンに送る。そしてエールデッキをシャッフルする。
 */
export default {
  number: 'hBP09-097',

  support: {
    canUse(ctx) {
      return ctx.player.deck.length > 0
        || ctx.findHolomems('self', { cheerCount: { gte: 1 } }).length > 0
        || (ctx.player.cheerDeck.length > 0 && ctx.holomems('self').length > 0);
    },
    *run(ctx) {
      ctx.draw(2);
      yield* ctx.returnCheerToCheerDeckBottom({
        from: 'stage',
        count: 1,
        optional: false,
      });
      yield* ctx.searchCheerDeckAndSend({
        match: { kind: 'cheer' },
        count: 1,
        reveal: true,
        shuffle: true,
        title: 'エールデッキから送るエールを選択',
      });
    },
  },

  ai: {
    roleTags: ['draw', 'ramp'],
    playValue: 3,
  },
};
