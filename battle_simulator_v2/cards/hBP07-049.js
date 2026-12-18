/**
 * エリザベス・ローズ・ブラッドフレイム (hBP07-049) 赤・2nd・HP210
 * アーツ「不撓のコンチェルタート」(130+): ライフ4以下+30／2以下ならかわりに+60
 * ギフト「絢爛のアインザッツ」: [センター/コラボ限定]相手ダウン時、自1人のアーツ必要無色-2
 */
export default {
  number: 'hBP07-049',
  arts: {
    '不撓のコンチェルタート': {
      dmgBonus(ctx) {
        const life = ctx.player.life.length;
        return life <= 2 ? 60 : (life <= 4 ? 30 : 0);
      },
    },
  },
  triggers: {
    *onAnyDown(ctx) {
      if (!ctx.inSourceZone('center', 'collab')) return;
      if (ctx.state.turnPlayer !== ctx.playerIdx) return;
      if (!ctx.downedInfo || ctx.downedInfo.ownerIdx === ctx.playerIdx) return;
      yield* ctx.buffHolomems({
        target: {},
        select: 'choose',
        kind: 'artCostReduce',
        amount: 2,
        extra: { color: '無色' },
        title: 'このターン アーツ必要無色-2 する自分のホロメンを選択',
      });
    },
  },
};
