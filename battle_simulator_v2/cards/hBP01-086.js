/** こぼ・かなえる (hBP01-086) 青・1st */
export default {
  number: 'hBP01-086',
  ai: {
    roleTags: ['removal'],
    synergyWith: { tags: ['ID'] },
    confirmValue: ({ engine, idx }) => (engine.state.players[1 - idx].back.length >= 2 ? 12 : -5),
    bloomValue: ({ engine, player, opp }) => (opp.back.length > 0 && engine._stageHolomems(player).some((h) => (h.stack[0].tags || []).includes('ID') && (h.cheers || []).length > 0) ? 24 : 0),
  },
  bloomEffect: {
    name: 'バーチャルマーケティング',
    *run(ctx) {
      if (ctx.holomems('opp', { zone: 'back' }).length === 0) return;
      const paid = yield* ctx.payCost({
        type: 'stageCheer',
        from: { tag: 'ID' },
        count: 1,
        optional: true,
        title: '自分の#IDホロメンのエール1枚をアーカイブして、相手のバックホロメン全員に特殊ダメージ10を与えますか？',
      });
      if (!paid.paid) return;
      yield* ctx.dealSpecialDamageTo({ target: { zone: 'back' }, select: 'all', amount: 10, noLifeOnDown: true });
    },
  },
};
