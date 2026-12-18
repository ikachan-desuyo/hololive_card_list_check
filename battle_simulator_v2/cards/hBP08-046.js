/**
 * エリザベス・ローズ・ブラッドフレイム (hBP08-046) 赤・1st
 * ギフト「マジェスティック・デヴォーション」: [コラボ限定]相手ターンに他の自#Justiceダウン時、2ndホロメン1枚サーチ
 */
export default {
  number: 'hBP08-046',
  triggers: {
    *onAnyDown(ctx) {
      if (!ctx.inSourceZone('collab') || ctx.state.turnPlayer === ctx.playerIdx) return;
      const di = ctx.downedInfo;
      if (!di || di.ownerIdx !== ctx.playerIdx || di.holomem === ctx.sourceHolomem) return;
      if (!ctx.hasTag(di.card, 'Justice')) return;
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', level: '2nd' },
        title: '公開して手札に加える2ndホロメンを選択',
      });
    },
  },
};
