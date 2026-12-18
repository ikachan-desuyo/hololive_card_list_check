/** 脱獄を果たした共犯者たち (hSD12-015) サポート・イベント */
const ONCE_KEY = 'hSD12-015:脱獄を果たした共犯者たち';

export default {
  number: 'hSD12-015',
  ai: {
    roleTags: ['removal', 'ramp'],
    supportValue: ({ engine, player }) => (engine.state.players.find((p) => p !== player)?.center ? 24 : 10),
  },
  support: {
    canUse(ctx) {
      if (ctx.oncePerTurnUsed(ONCE_KEY)) return false;
      const stage = ctx.holomems('self');
      return stage.length > 0
        && stage.every((e) => ctx.hasTag(e.top, 'Advent'))
        && (!!ctx.opponent.center || ctx.hasCards('archive', { kind: 'cheer' }));
    },
    *run(ctx) {
      ctx.markOncePerTurn(ONCE_KEY);
      yield* ctx.dealSpecialDamageTo({ target: { zone: 'center' }, select: 'unique', amount: 20 });
      yield* ctx.sendCheerFromArchive({ count: 1, title: 'アーカイブから送るエールを選択' });
    },
  },
};
