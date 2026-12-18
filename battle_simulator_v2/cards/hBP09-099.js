/**
 * スピード違反 (hBP09-099) サポート・イベント
 * このカードは、自分の推しホロメンが〈大空スバル〉で、
 * 自分のステージのエールの枚数が相手より少ない時にしか使えない。
 * 自分のアーカイブのエール2枚を、自分のホロメン1人に送る。
 */
export default {
  number: 'hBP09-099',

  support: {
    canUse(ctx) {
      if (!ctx.nameIs(ctx.player.oshi, '大空スバル')) return false;
      const myCheers = ctx.holomems('self').reduce((s, e) => s + ctx.engine._cheerCountValue(e.holomem, ctx.playerIdx), 0);
      const oppCheers = ctx.holomems('opp').reduce((s, e) => s + ctx.engine._cheerCountValue(e.holomem, 1 - ctx.playerIdx), 0);
      return myCheers < oppCheers
        && ctx.hasCards('archive', { kind: 'cheer' })
        && ctx.holomems('self').length > 0;
    },
    *run(ctx) {
      yield* ctx.sendCheerFromArchive({
        count: 2,
        singleTarget: true,
        optional: false,
        title: '自分のホロメン1人に送るアーカイブのエールを選択',
      });
    },
  },

  ai: {
    roleTags: ['ramp', 'recycle'],
    synergyWith: { names: ['大空スバル'], tags: ['2期生'] },
    playValue: ({ player }) => (player.archive.filter((c) => c.kind === 'cheer').length >= 2 ? 6 : 3),
  },
};
