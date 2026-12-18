/** こぼ・かなえる (hBP03-045) 青・1st・Buzz */
export default {
  number: 'hBP03-045',
  ai: {
    roleTags: ['removal'],
    synergyWith: { tags: ['ID'] },
    confirmValue: ({ engine, idx }) => (engine.state.players[1 - idx].back.length > 0 ? 10 : -10),
  },
  bloomEffect: {
    name: 'ブルーレイン',
    *run(ctx) {
      const paid = yield* ctx.payCost({
        type: 'stageCheer',
        from: { tag: 'ID' },
        count: 1,
        optional: true,
        title: '#IDホロメンのエール1枚をアーカイブして相手のバックに特殊ダメージ30(10ずつ)を与えますか？',
      });
      if (!paid.paid) return;
      for (let i = 0; i < 3; i++) {
        if (ctx.holomems('opp', { zone: 'back' }).length === 0) break;
        yield* ctx.dealSpecialDamageTo({
          target: { zone: 'back' },
          amount: 10,
          noLifeOnDown: true,
          title: `特殊ダメージ10を与える相手バックホロメンを選択（${i + 1}/3）`,
        });
      }
    },
  },
  arts: {
    '元気いっぱい！': {
      dmgBonus(ctx) {
        return ctx.holomems('opp', { zone: 'back', damaged: true }).length * 10;
      },
    },
  },
};
