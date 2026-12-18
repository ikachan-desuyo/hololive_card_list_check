/**
 * 大神ミオ (hBP07-024) 緑・Debut・HP130
 * ギフト「ウチの大切な家族」[T1]: このホロメンに〈ミオファ〉が付いた時1ドロー
 * アーツ「今日もいっぱい笑っていこう」(10+): デッキ上1枚アーカイブ可、サポートなら+30
 */
export default {
  number: 'hBP07-024',
  triggers: {
    *onAttached(ctx) {
      if (!ctx.sourceCard || !ctx.nameIs(ctx.sourceCard, 'ミオファ')) return;
      const host = ctx.sourceHolomem;
      if (host._mioDrewTurn === ctx.state.turn) return;
      host._mioDrewTurn = ctx.state.turn;
      ctx.draw(1);
    },
  },
  arts: {
    '今日もいっぱい笑っていこう': {
      *run(ctx) {
        if (ctx.player.deck.length === 0) return;
        const ok = yield ctx.confirm('デッキの上から1枚をアーカイブしますか？（サポートならこのアーツ+30）');
        if (!ok) return;
        const { revealed } = yield* ctx.revealTopDeckAndProcess({
          count: 1, useRevealBonus: false, match: () => true, dest: 'archive',
        });
        if (revealed[0]?.kind === 'support') ctx.addArtBonus(30, 'アーカイブしたカードがサポート');
      },
    },
  },
};
