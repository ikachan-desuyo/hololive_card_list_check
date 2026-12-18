/** こぼ・かなえる (hBP05-049) 青・2nd */
export default {
  number: 'hBP05-049',
  ai: { roleTags: ['ramp', 'removal'], synergyWith: { names: ['こぼ・かなえる'] } },
  arts: {
    '雨跡をなぞる': {
      *run(ctx) {
        const totalDmg = ctx.findHolomems('opp', { zone: 'back' }).reduce((s, e) => s + e.holomem.damage, 0);
        if (totalDmg < 80) return;
        yield* ctx.sendCheerFromArchive({
          match: { kind: 'cheer', color: '青' },
          target: { name: 'こぼ・かなえる' },
          count: 1,
          optional: true,
          title: '送る青エールを選択（アーカイブ・任意）',
        });
      },
    },
    '残響する雨音': {
      *run(ctx) {
        const paid = yield* ctx.payCost({
          type: 'selfCheer',
          count: 2,
          optional: true,
          title: 'エール2枚をアーカイブして相手バック全員に特殊ダメージ30を与えますか？',
        });
        if (!paid.paid) return;
        yield* ctx.dealSpecialDamageTo({ target: { zone: 'back' }, side: 'opp', amount: 30, select: 'all', noLifeOnDown: true });
      },
    },
  },
};
