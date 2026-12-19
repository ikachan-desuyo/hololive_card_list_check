/**
 * ベスティア・ゼータ (hBP07-018) 白・1st・HP160
 * コラボエフェクト「Horse Doko?」: デッキ上1枚公開→サポートなら手札、それ以外は上戻し
 * アーツ「うまみ～うまみ～♪」(30+): 今ターンにイベント使用済みなら+30
 */
export default {
  number: 'hBP07-018',
  ai: { collabValue: ({ player }) => (player.deck.length > 0 ? 45 : 0) },
  collabEffect: {
    name: 'Horse Doko?',
    *run(ctx) {
      yield* ctx.revealTopDeckAndProcess({
        count: 1,
        match: { kind: 'support' },
        dest: 'hand',
        rest: 'top',
      });
    },
  },
  arts: {
    'うまみ～うまみ～♪': {
      dmgBonus: (ctx) =>
        (ctx.countSupportThisTurn((c) => c.kind === 'support' && c.supportType === 'イベント') > 0 ? 30 : 0),
    },
  },
};
