/**
 * ムーナ・ホシノヴァ (hBP09-062) ホロメン・青・2nd (HP: 200)
 * ギフト「夜を照らす光」:
 *   このホロメンが相手のホロメンをダウンさせた時、自分のステージに#ID1期生を持つホロメンが5人以上いるなら、
 *   相手のホロメン1人に特殊ダメージ50を与える。（Q771）
 * アーツ「魅惑の佇まい」(青青青青青 120+):
 *   自分の推しホロメンが〈ムーナ・ホシノヴァ〉なら、このホロメンの青エール5枚をアーカイブできる：
 *   自分のステージの#ID1期生を持つホロメン1人につき、このアーツ+20。
 */
function countId1(ctx) {
  return ctx.findHolomems('self', { tag: 'ID1期生' }).length;
}

export default {
  number: 'hBP09-062',

  triggers: {
    *onOpponentDown(ctx) {
      if (countId1(ctx) < 5) return;
      yield* ctx.dealSpecialDamageTo({
        side: 'opp',
        amount: 50,
      });
    },
  },

  arts: {
    '魅惑の佇まい': {
      *run(ctx) {
        if (!ctx.nameIs(ctx.player.oshi, 'ムーナ・ホシノヴァ')) return;
        const self = ctx.sourceHolomem;
        if (!self) return;
        const blueCount = self.cheers.reduce(
          (sum, c) => sum + (ctx.cheerEffectiveColors(self, c).has('青')
            ? (ctx.engine.effects?.cheerCountMultiplier?.(self, ctx.playerIdx, c) || 1)
            : 0),
          0,
        );
        if (blueCount < 5) return;
        const id1Count = countId1(ctx);
        const ok = yield ctx.confirm(
          `青エール5枚をアーカイブしてアーツ+${id1Count * 20}しますか？`,
          'アーカイブする',
          'しない',
          {
            intent: 'optionalCheerCost',
            cheerCostCount: 5,
            cheerCostType: 'selfCheer',
            costReward: { bonusArtDmgFlat: id1Count * 20, cheerCostColor: '青' },
          },
        );
        if (!ok) return;
        const paid = yield* ctx.payCost({
          type: 'selfCheer',
          match: (c) => ctx.cheerEffectiveColors(self, c).has('青'),
          count: 5,
          title: 'アーカイブする青エールを選択',
        });
        if (paid.count >= 5) {
          ctx.addArtBonus(id1Count * 20, `青エール5枚アーカイブ（#ID1期生${id1Count}人）`);
        }
      },
    },
  },

  ai: {
    roleTags: ['removal', 'finisher'],
    synergyWith: { names: ['ムーナ・ホシノヴァ'], tags: ['ID1期生'] },
    onArtDownSpecialDamage: ({ engine, idx }) => countId1(engine._effectContext(idx)) >= 5 ? 50 : 0,
  },
};
