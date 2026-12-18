/**
 * 博衣こより (hEB01-020) 1st・黄・#サマー
 * アーツ「ドキッとさせる実験開始～！」50+:
 *   自分のデッキの上から、自分のステージのエールと同じ枚数を公開する。
 *   公開したホロメン1枚につき、このアーツ+10。そして公開したカードをデッキに戻してシャッフルする。
 */
export default {
  number: 'hEB01-020',
  arts: {
    'ドキッとさせる実験開始～！': {
      *run(ctx) {
        const totalCheers = ctx.holomems('self').reduce(
          (sum, e) => sum + (ctx.engine._cheerCountValue ? ctx.engine._cheerCountValue(e.holomem, ctx.playerIdx) : e.holomem.cheers.length),
          0,
        );
        const { revealed } = yield* ctx.revealTopDeckAndProcess({
          count: totalCheers,
          useRevealBonus: true,
          match: () => false,
          rest: 'shuffle',
        });
        if (revealed.length === 0) ctx.shuffleDeck();
        const holoCount = revealed.filter((c) => c.kind === 'holomen').length;
        if (holoCount > 0) {
          ctx.addArtBonus(holoCount * 10, 'ドキッとさせる実験開始～！');
        }
      },
    },
  },
  ai: {
    roleTags: ['comboPiece'],
    synergyWith: { names: ['博衣こより', 'こよりの助手くん'] },
  },
};
