/** 鈴鳴つづり Buzz 1st（hBP10-076） */
function stageCheerTotal(ctx, side) {
  const idx = side === 'opp' ? 1 - ctx.playerIdx : ctx.playerIdx;
  return ctx.holomems(side).reduce((s, e) => s + ctx.engine._cheerCountValue(e.holomem, idx), 0);
}

export default {
  number: 'hBP10-076',
  // ギフト: ヤギの郵便屋さん (相手のパフォーマンスステップ終了時、自エールが相手より少なければアーカイブからエール1枚を自身へ)
  triggers: {
    *onOpponentPerformanceEnd(ctx) {
      if (stageCheerTotal(ctx, 'self') >= stageCheerTotal(ctx, 'opp')) return;
      yield* ctx.sendCheerFromArchive({
        target: { self: true },
        count: 1,
        singleTarget: true,
        optional: false,
      });
    },
  },
  arts: {
    'お届け物は丁寧にっ…！？': {
      *run(ctx) {
        yield* ctx.lookTopDeckAndPick({
          count: 4,
          pick: 1,
          upTo: true,
          match: { kind: 'holomen', name: '鈴鳴つづり' },
          dest: 'hand',
          rest: 'bottom',
          orderRest: true,
        });
      },
    },
  },
  ai: { roleTags: ['ramp', 'search'], synergyWith: { names: ['鈴鳴つづり'], tags: ['アソビ★まわり隊！'] } },
};
