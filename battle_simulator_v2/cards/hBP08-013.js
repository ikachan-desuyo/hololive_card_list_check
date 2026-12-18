/**
 * IRyS (hBP08-013) 白・2nd・HP200
 * ギフト「勝利のティータイム」: 相手ダウン時、デッキ上1枚をホロパワーへ
 * アーツ「萌え萌えキュンしちゃった？」(70+): 紫エール付きなら+50
 */
export default {
  number: 'hBP08-013',
  triggers: {
    *onOpponentDown(ctx) { ctx.millToHoloPower(1); },
  },
  arts: {
    '萌え萌えキュンしちゃった？': {
      dmgBonus: (ctx) => (ctx.sourceHolomem && ctx.cheerCountOfColor(ctx.sourceHolomem, '紫') > 0 ? 50 : 0),
    },
  },
};
