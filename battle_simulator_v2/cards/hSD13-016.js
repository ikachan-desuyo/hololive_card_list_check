/** Justice (hSD13-016) サポート・イベント・LIMITED */
export default {
  number: 'hSD13-016',
  ai: {
    roleTags: ['search', 'draw'],
    supportValue({ engine, player }) {
      if (player.hand.length - 1 > 6) return 0;
      return engine._stageHolomems(player).some((h) => (h.stack[0].tags || []).includes('Justice')) ? 26 : 14;
    },
  },
  support: {
    canUse: (ctx) => ctx.player.hand.length - 1 <= 6 && ctx.player.deck.length > 0,
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 4, min: 0, max: 4, upTo: true,
        match: { kind: 'holomen', tag: 'Justice' },
        dest: 'hand', rest: 'bottom', orderRest: true,
        title: '手札に加える #Justice のホロメンを選択（任意・好きな枚数）',
      });
    },
  },
};
