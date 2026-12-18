/**
 * うまみー！ (hBP07-093) サポート・イベント
 * [T1] 自コラボ〈ベスティア・ゼータ〉1人アーツ+40→サイコロ6以外ならデッキに戻してシャッフル
 */
export default {
  number: 'hBP07-093',
  ai: { supportValue: () => 30 },
  support: {
    canUse: (ctx) =>
      !ctx.usedSupportNamed('うまみー！')
      && ctx.findHolomems('self', { zone: 'collab', name: 'ベスティア・ゼータ' }).length > 0,
    *run(ctx) {
      yield* ctx.buffHolomems({
        target: { zone: 'collab', name: 'ベスティア・ゼータ' },
        select: 'choose', kind: 'artsPlus', amount: 40,
        title: 'このターン アーツ+40 する コラボの〈ベスティア・ゼータ〉を選択',
      });
      if ((yield* ctx.rollDice()) !== 6) {
        ctx.markReturnSelfToDeck();
        ctx.log('うまみー！: 6以外のため、このカードをデッキに戻してシャッフルする');
      }
    },
  },
};
