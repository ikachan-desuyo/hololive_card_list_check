/** ホロリスの輪 (hSD01-020) サポート・イベント */
export default {
  number: 'hSD01-020',
  ai: {
    roleTags: ['ramp'],
    supportValue({ engine, player }) {
      const hasCheer = player.archive.some((c) => c.kind === 'cheer');
      return hasCheer && engine._stageHolomems(player).length > 0 ? 14 : 0;
    },
  },
  support: {
    canUse: (ctx) => ctx.hasCards('archive', { kind: 'cheer' }) && ctx.holomems('self').length > 0,
    *run(ctx) {
      const value = yield* ctx.rollDice();
      if (value < 3) return;
      yield* ctx.sendCheerFromArchive({ count: 1, title: 'ホロメンに送るエールをアーカイブから選択' });
    },
  },
};
