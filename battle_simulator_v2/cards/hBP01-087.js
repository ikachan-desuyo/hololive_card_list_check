/** こぼ・かなえる (hBP01-087) 青・2nd */
export default {
  number: 'hBP01-087',
  ai: {
    roleTags: ['removal', 'finisher'],
    confirmValue: ({ engine, idx }) => (engine.state.players[1 - idx].back.length > 0 ? 10 : -10),
  },
  arts: {
    '雨のマントラ': {
      *run(ctx) {
        if (ctx.holomems('opp', { zone: 'back' }).length === 0) return;
        const paid = yield* ctx.payCost({
          type: 'selfCheer',
          count: 1,
          optional: true,
          title: 'このホロメンのエール1枚をアーカイブして、相手のバックホロメン全員に特殊ダメージ20を与えますか？',
        });
        if (!paid.paid) return;
        yield* ctx.dealSpecialDamageTo({ target: { zone: 'back' }, select: 'all', amount: 20, noLifeOnDown: true });
      },
    },
    '波のマントラ': {
      *run(ctx) {
        const backs = ctx.holomems('opp', { zone: 'back' });
        const total = backs.reduce((s, e) => s + (e.holomem.damage || 0), 0);
        if (total <= 0 || !ctx.opponent.center) return;
        const paid = yield* ctx.payCost({
          type: 'selfCheer',
          count: 2,
          optional: true,
          title: `このホロメンのエール2枚をアーカイブして、相手センターに特殊ダメージ${total}を与えますか？`,
        });
        if (!paid.paid) return;
        yield* ctx.dealSpecialDamageTo({ target: { zone: 'center' }, select: 'unique', amount: total });
      },
    },
  },
};
