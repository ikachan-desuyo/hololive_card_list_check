/** 音乃瀬奏 (hBP03-083) 黄・1st・Buzz */
export default {
  number: 'hBP03-083',
  ai: { roleTags: ['ramp'] },
  triggers: {
    *onOpponentPerformanceEnd(ctx) {
      if (!ctx.lifeDecreasedThisPerf || !ctx.sourceHolomem) return;
      yield* ctx.sendCheerFromArchive({
        target: { self: true },
        optional: true,
        title: 'このホロメンに送るアーカイブのエールを選択',
      });
    },
  },
};
