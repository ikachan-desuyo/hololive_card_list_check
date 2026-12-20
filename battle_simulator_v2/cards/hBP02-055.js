/** 森カリオペ (hBP02-055) 紫・Debut */
export default {
  number: 'hBP02-055',
  ai: {
    synergyWith: { tags: ['Myth'] },
    confirmValue: ({ engine, idx }) => (engine.state.players[idx].hand.length >= 2 ? 8 : -5),
    collabValue: ({ engine, player }) => (engine._stageHolomems(player).some((h) => (h.stack[0].tags || []).includes('Myth')) && player.hand.some((c) => c.kind === 'holomen') && player.deck.length > 0 ? 22 : 0),
  },
  collabEffect: {
    name: 'ショータイム',
    *run(ctx) {
      if (ctx.holomems('self', { tag: 'Myth' }).length === 0) return;
      const paid = yield* ctx.payCost({
        type: 'hand',
        match: { kind: 'holomen' },
        count: 1,
        optional: true,
        title: '手札のホロメン1枚をアーカイブして #Myth ホロメン1人のアーツ+20しますか？',
      });
      if (!paid.paid) return;
      yield* ctx.buffHolomems({
        target: { tag: 'Myth' },
        select: 'choose',
        count: 1,
        kind: 'artsPlus',
        amount: 20,
        title: 'このターン アーツ+20する #Myth ホロメンを選択',
      });
    },
  },
};
