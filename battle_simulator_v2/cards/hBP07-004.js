/**
 * 赤井はあと (hBP07-004) 推しホロメン・赤
 * 推しステージスキル「はあちゃまなう」[T1]: 自ターンに自〈赤井はあと〉が自能力でデッキに戻った時、2ドロー（強制 10.8 / Q584, Q587）
 * 推しスキル「ワールドワイドな最強アイドル！」[-2][T1]: 自バックDebut〈赤井はあと〉1人デッキ下→自〈赤井はあと〉1人アーツ+50
 */
const BACK_DEBUT_HAATO = { zone: 'back', name: '赤井はあと', level: 'Debut' };

export default {
  number: 'hBP07-004',
  oshiStageSkill: {
    name: 'はあちゃまなう',
    *onReturnedToDeck(ctx, cards) {
      if (ctx.state.turnPlayer !== ctx.playerIdx) return;
      if (!cards.some((c) => ctx.nameIs(c, '赤井はあと'))) return;
      if (ctx.player._haachamaNowTurn === ctx.state.turn) return;
      ctx.player._haachamaNowTurn = ctx.state.turn;
      ctx.draw(2);
    },
  },
  oshiSkill: {
    name: 'ワールドワイドな最強アイドル！',
    aiSkip: (engine, idx) => !(engine.state.players[idx].back || []).some((h) => h && engine._nameIs(h.stack[0], '赤井はあと') && engine._hasBloomLevel(h, 'Debut')),
    ai: { value: 50 },
    *run(ctx) {
      yield* ctx.returnCardsToDeck({
        from: 'stage', match: BACK_DEBUT_HAATO, count: 1, dest: 'bottom',
        title: 'デッキの下に戻すバックの Debut〈赤井はあと〉を選択',
      });
      yield* ctx.buffHolomems({
        target: { name: '赤井はあと' },
        select: 'choose',
        kind: 'artsPlus',
        amount: 50,
        title: 'アーツ+50する〈赤井はあと〉を選択',
        description: 'このターン、選んだ〈赤井はあと〉のアーツ+50',
      });
    },
  },
};
