/** スバちょこルーナ (hSD04-012) サポート・イベント・LIMITED */
const TARGET_NAMES = ['大空スバル', '癒月ちょこ', '姫森ルーナ'];

export default {
  number: 'hSD04-012',
  ai: {
    roleTags: ['search', 'draw'],
    supportValue({ engine, player }) {
      if (player.hand.length - 1 > 6) return 0;
      return engine._stageHolomems(player).some((h) => TARGET_NAMES.some((n) => engine._nameIs(h.stack[0], n))) ? 24 : 12;
    },
  },
  support: {
    canUse: (ctx) => ctx.player.hand.length - 1 <= 6 && ctx.player.deck.length > 0,
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 4, min: 0, max: 4, upTo: true,
        match: { kind: 'holomen', name: TARGET_NAMES },
        dest: 'hand', rest: 'bottom', orderRest: true,
        title: '手札に加えるホロメンを選択（任意）',
      });
    },
  },
};
