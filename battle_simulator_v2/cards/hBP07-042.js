/**
 * 赤井はあと (hBP07-042) 赤・2nd・HP200
 * アーツ「純心タランテラ」(80): 相手センターとコラボに特殊40
 * アーツ「幸せへの旅路」(140+): 今ターン自ホロメンがステージからデッキに戻っていたら+50
 */
export default {
  number: 'hBP07-042',
  arts: {
    '純心タランテラ': {
      *run(ctx) {
        yield* ctx.dealSpecialDamageTo({ target: { zone: ['center', 'collab'] }, select: 'all', amount: 40 });
      },
    },
    '幸せへの旅路': {
      dmgBonus: (ctx) => (ctx.player.holomemReturnedToDeckThisTurn ? 50 : 0),
    },
  },
};
