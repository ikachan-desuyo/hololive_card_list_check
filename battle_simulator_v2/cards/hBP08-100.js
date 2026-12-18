/**
 * Myth (hBP08-100) サポート・イベント・LIMITED
 * 条件: このカードを含まず手札6枚以下
 * 効果: デッキ上4枚→#Mythホロメン好きな枚数手札・残り下戻し
 */
export default {
  number: 'hBP08-100',
  ai: { supportValue: () => 28 },
  support: {
    canUse: (ctx) => ctx.player.hand.length - 1 <= 6 && ctx.player.deck.length > 0,
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 4, min: 0, max: 99, upTo: true,
        match: { kind: 'holomen', tag: 'Myth' },
        dest: 'hand', rest: 'bottom', orderRest: true,
        title: '手札に加える#Mythホロメンを選択（任意）',
      });
    },
  },
};
