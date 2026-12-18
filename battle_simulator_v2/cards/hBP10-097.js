/** 莉々華が作ったご飯食べられるよね？（イベント / hBP10-097） */
export default {
  number: 'hBP10-097',
  support: {
    oncePerTurn: true,
    canUse: (ctx) => !ctx.oncePerTurnUsed('hBP10-097:莉々華が作ったご飯食べられるよね？')
      && ctx.findHolomems('self', { name: '一条莉々華' }).length > 0,
    *run(ctx) {
      if (ctx.oncePerTurnUsed('hBP10-097:莉々華が作ったご飯食べられるよね？')) return;
      ctx.markOncePerTurn('hBP10-097:莉々華が作ったご飯食べられるよね？');
      yield* ctx.buffHolomems({
        target: { name: '一条莉々華' },
        select: 'choose',
        count: 1,
        kind: 'artsPlus',
        amount: 10,
        description: '莉々華が作ったご飯食べられるよね？（アーツ+10）',
      });
      if (ctx.countCards('archive', { name: '限界飯' }) >= 3) {
        yield* ctx.sendCheerFromArchive({
          target: { name: '一条莉々華' },
          count: 1,
          singleTarget: true,
          optional: false,
        });
      }
    },
  },
  ai: { roleTags: ['ramp', 'comboPiece'], playValue: 75, synergyWith: { names: ['一条莉々華', '限界飯'] } },
};
