/** 月曜日ちゃん（イベント LIMITED / hBP10-091） */
export default {
  number: 'hBP10-091',
  support: {
    canUse: (ctx) => ctx.nameIs(ctx.player.oshi, '音乃瀬奏')
      && ctx.findHolomems('self', { name: '音乃瀬奏' }).length > 0,
    *run(ctx) {
      yield* ctx.buffHolomems({
        target: { name: '音乃瀬奏' },
        select: 'all',
        kind: 'artsPlus',
        amount: 20,
        description: '月曜日ちゃん（アーツ+20）',
      });
      const sent = yield* ctx.sendCheerFromArchive({
        target: { name: '音乃瀬奏' },
        min: 1,
        max: 3,
        distribute: true,
        optional: false,
      });
      const uniqueHosts = new Set(sent.map((s) => s.holomem)).size;
      if (uniqueHosts > 0) ctx.draw(uniqueHosts);
    },
  },
  ai: { roleTags: ['ramp', 'draw', 'finisher'], playValue: 85, synergyWith: { names: ['音乃瀬奏'] } },
};
