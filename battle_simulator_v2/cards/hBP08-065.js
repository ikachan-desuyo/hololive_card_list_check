/**
 * 鷹嶺ルイ (hBP08-065) 紫・1st・HP180
 * ブルームエフェクト「大穴きちゃーーー！」: [センター限定]手札1枚アーカイブ可→サイコロ1なら3ドロー／他1ドロー
 * アーツ「差していくよ！」(50+): 手札2枚以下なら+30
 */
export default {
  number: 'hBP08-065',
  ai: { bloomValue: ({ engine, player, holomem }) => (holomem && engine._zoneOf(holomem) === 'center' && player.hand.length >= 2 && player.deck.length > 0 ? 50 : 0) },
  bloomEffect: {
    name: '大穴きちゃーーー！',
    zone: ['center'],
    *run(ctx) {
      if (!ctx.inSourceZone('center')) return;
      const paid = yield* ctx.payCost({
        type: 'hand', count: 1, optional: true,
        title: 'アーカイブする手札を1枚選択（大穴きちゃーーー！）',
      });
      if (!paid.paid) return;
      const value = yield* ctx.rollDice();
      ctx.draw(value === 1 ? 3 : 1);
    },
  },
  arts: {
    '差していくよ！': {
      dmgBonus: (ctx) => (ctx.player.hand.length <= 2 ? 30 : 0),
    },
  },
};
