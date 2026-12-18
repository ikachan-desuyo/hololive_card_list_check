/** 不知火建設 (hSD07-014) サポート・イベント・LIMITED */
const TARGET_NAMES = ['不知火フレア', '尾丸ポルカ', 'さくらみこ', '星街すいせい', '白銀ノエル'];

export default {
  number: 'hSD07-014',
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
        title: '手札に加える対象ホロメンを選択（任意）',
      });
    },
  },
};
