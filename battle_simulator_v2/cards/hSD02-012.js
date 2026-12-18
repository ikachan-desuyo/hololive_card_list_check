/** いろはにほへっと あやふぶみ (hSD02-012) サポート・イベント・LIMITED */
const TARGET_NAMES = ['白上フブキ', '大神ミオ', '百鬼あやめ'];

export default {
  number: 'hSD02-012',
  ai: {
    roleTags: ['search', 'draw'],
    supportValue({ engine, player }) {
      if (player.hand.length - 1 > 6 || player.deck.length === 0) return 0;
      const targets = player.deck.filter((c) => c.kind === 'holomen' && TARGET_NAMES.some((n) => engine._nameIs(c, n))).length;
      return Math.round(Math.min(4, player.deck.length) * (targets / player.deck.length) * 20);
    },
  },
  support: {
    canUse: (ctx) => ctx.player.hand.length - 1 <= 6 && ctx.player.deck.length > 0,
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 4, min: 0, max: 4, upTo: true,
        match: { kind: 'holomen', name: TARGET_NAMES },
        dest: 'hand', rest: 'bottom', orderRest: true,
        title: '手札に加えるホロメンを選択（〈白上フブキ〉/〈大神ミオ〉/〈百鬼あやめ〉・任意）',
      });
    },
  },
};
