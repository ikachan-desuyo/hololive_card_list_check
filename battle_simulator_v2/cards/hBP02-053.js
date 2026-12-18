/** クレイジー・オリー (hBP02-053) 紫・2nd */
export default {
  number: 'hBP02-053',
  ai: {
    synergyWith: { tags: ['ID2期生'] },
    confirmValue: ({ engine, idx }) => (engine.state.players[idx].hand.length >= 3 ? 6 : -10),
  },
  bloomEffect: {
    name: '蘇りしゾンビ',
    *run(ctx) {
      const paid = yield* ctx.payCost({
        type: 'hand',
        count: 2,
        optional: true,
        title: '手札2枚をアーカイブして、このターンの間このホロメンのアーツ+40しますか？',
      });
      if (!paid.paid) return;
      yield* ctx.buffHolomems({
        select: 'self',
        kind: 'artsPlus',
        amount: 40,
        description: 'このターン、クレイジー・オリーのアーツ+40',
      });
    },
  },
  arts: {
    '計算された戦術': {
      dmgBonus(ctx) {
        return ctx.holomems('self', { tag: 'ID2期生', level: '2nd' }).length >= 2 ? 40 : 0;
      },
    },
  },
};
