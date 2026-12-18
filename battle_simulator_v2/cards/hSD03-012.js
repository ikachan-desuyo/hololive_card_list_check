/** 泥棒建設 (hSD03-012) サポート・イベント・LIMITED */
const TARGET_NAMES = ['猫又おかゆ', '鷹嶺ルイ', '大神ミオ', '白上フブキ', 'ラプラス・ダークネス', '戌神ころね'];

export default {
  number: 'hSD03-012',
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
