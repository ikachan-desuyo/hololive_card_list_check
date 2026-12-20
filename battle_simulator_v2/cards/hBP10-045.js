/** 百灯キョーコ 2nd（hBP10-045） */
export default {
  number: 'hBP10-045',
  bloomEffect: {
    name: 'お困りごとは解決あるのみ',
    *run(ctx) {
      if (!ctx.nameIs(ctx.player.oshi, '百灯キョーコ')) return;
      yield* ctx.sendCheerFromArchive({
        target: { self: true },
        min: 1,
        max: 2,
        singleTarget: true,
        optional: true,
      });
    },
  },
  arts: {
    'ほとばしる情熱': {
      *run(ctx) {
        const totalCheers = ctx.holomems('self')
          .reduce((s, e) => s + ctx.engine._cheerCountValue(e.holomem, ctx.playerIdx), 0);
        if (totalCheers > ctx.player.hand.length) ctx.drawUntil(totalCheers);
      },
    },
  },
  ai: { roleTags: ['ramp', 'draw', 'finisher'], synergyWith: { names: ['百灯キョーコ'], tags: ['アソビ★まわり隊！'] }, bloomValue: ({ engine, player }) => (player.oshi && engine._nameIs(player.oshi, '百灯キョーコ') && player.archive.some((c) => c.kind === 'cheer') ? 40 : 0), },
};
