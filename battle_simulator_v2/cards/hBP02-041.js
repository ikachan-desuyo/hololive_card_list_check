/** 猫又おかゆ (hBP02-041) 青・1st・Buzz */
export default {
  number: 'hBP02-041',
  ai: {
    roleTags: ['removal'],
    confirmValue: ({ engine, idx }) => {
      const opp = engine.state.players[1 - idx];
      return opp.center || opp.back.length > 0 ? 12 : -10;
    },
  },
  auraSpecialDmgPlus(src, sourceHolomem, targetEntry, engine) {
    if (engine._zoneOf(src) !== 'center' || !engine._nameIs(sourceHolomem.stack[0], '猫又おかゆ')) return 0;
    const tgt = targetEntry?.holomem;
    if (!tgt || engine._zoneOf(tgt) !== 'center') return 0;
    const srcOwner = engine.state.players.findIndex((p) => engine._stageHolomems(p).includes(src));
    const tgtOwner = engine.state.players.findIndex((p) => engine._stageHolomems(p).includes(tgt));
    return srcOwner >= 0 && tgtOwner >= 0 && srcOwner !== tgtOwner ? 20 : 0;
  },
  arts: {
    'ぽいずん猫': {
      *run(ctx) {
        const paid = yield* ctx.payCost({
          type: 'selfCheer',
          match: (c) => ctx.cheerEffectiveColors(ctx.sourceHolomem, c).has('青'),
          count: 1,
          optional: true,
          title: '青エール1枚をアーカイブして特殊ダメージを与えますか？',
        });
        if (!paid.paid) return;
        yield* ctx.dealSpecialDamageTo({ target: { zone: 'center' }, select: 'unique', amount: 20 });
        yield* ctx.dealSpecialDamageTo({
          target: { zone: 'back' },
          amount: 20,
          title: '特殊ダメージ20を与える相手のバックホロメンを選択',
        });
      },
    },
  },
};
