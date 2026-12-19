/**
 * 角巻わため (hBP07-001) 推しホロメン・白
 * 推しステージスキル「ドドドライブ」: 自〈角巻わため〉アーツ使用時、デッキ上1枚をホロパワーへ
 * 推しスキル「角ドリルしたろか？」[-6][T1]: このターン、自〈角巻わため〉全員のアーツ+100
 */
export default {
  number: 'hBP07-001',
  oshiStageSkill: {
    name: 'ドドドライブ',
    *onArtsUse(ctx) {
      const top = ctx.sourceHolomem?.stack[0];
      if (!top || !ctx.nameIs(top, '角巻わため')) return;
      ctx.millToHoloPower(1);
    },
  },
  oshiSkill: {
    name: '角ドリルしたろか？',
    aiSkip(engine, idx) {
      const p = engine.state.players[idx];
      if (engine.state.firstPlayer === idx && p.turnCount === 1) return true;
      return ![p.center, p.collab].some((h) => h && !h.rested && engine._nameIs(h.stack[0], '角巻わため') && (h.stack[0].arts || []).some((a) => engine._canPayCheers(h.cheers, a.cost)));
    },
    ai: { value: 90 },
    *run(ctx) {
      yield* ctx.buffHolomems({
        target: { name: '角巻わため' },
        kind: 'artsPlus',
        amount: 100,
        description: 'このターンの間、自分のステージの〈角巻わため〉全員のアーツ+100',
      });
    },
  },
};
