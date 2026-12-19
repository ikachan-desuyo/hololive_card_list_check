/**
 * 不知火フレア (hBP08-086) 黄・1st・HP160
 * ブルームエフェクト「俺のイナー！」: エールデッキ上1枚を自[〈不知火フレア〉か#EN]へ送れる
 * アーツ「最高のともだち」(20+): 自センターが2ndなら+30
 */
const isFlareOrEN = (ctx, card) => ctx.nameIs(card, '不知火フレア') || ctx.hasTag(card, 'EN');

export default {
  number: 'hBP08-086',
  ai: { bloomValue: ({ player }) => (player.cheerDeck.length > 0 ? 50 : 0), cheerGain: 1 },
  bloomEffect: {
    name: '俺のイナー！',
    *run(ctx) {
      if (ctx.player.cheerDeck.length === 0) return;
      const target = yield ctx.chooseHolomem({
        side: 'self', optional: true,
        filter: (e) => isFlareOrEN(ctx, e.top),
        title: 'エールデッキの上から1枚を送る自分のホロメンを選択（〈不知火フレア〉か#EN持ち）',
      });
      if (target) ctx.sendCheerFromCheerDeckTop(target.holomem);
    },
  },
  arts: {
    '最高のともだち': {
      dmgBonus: (ctx) => (ctx.player.center && ctx.isBloomLevel(ctx.player.center, '2nd') ? 30 : 0),
    },
  },
};
