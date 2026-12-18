/** First Gravity (hSD01-021) サポート・イベント・LIMITED */
const TARGET_NAMES = ['ときのそら', 'AZKi'];

export default {
  number: 'hSD01-021',
  ai: {
    roleTags: ['search', 'draw'],
    supportValue({ engine, player }) {
      if (player.hand.length - 1 > 6) return 0;
      const hasMatch = engine._stageHolomems(player).some((h) => TARGET_NAMES.some((n) => engine._nameIs(h.stack[0], n)));
      return hasMatch ? 24 : 12;
    },
  },
  support: {
    canUse: (ctx) => ctx.player.hand.length - 1 <= 6 && ctx.player.deck.length > 0,
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 4, min: 0, max: 4, upTo: true,
        match: { kind: 'holomen', name: TARGET_NAMES },
        dest: 'hand', rest: 'bottom', orderRest: true,
        title: '手札に加える〈ときのそら〉/〈AZKi〉を選択（任意）',
      });
    },
  },
};
