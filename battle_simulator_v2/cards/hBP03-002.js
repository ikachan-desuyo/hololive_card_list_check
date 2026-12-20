/** 獅白ぼたん (hBP03-002) 推しホロメン・緑 */
const BOTAN_NAME = '獅白ぼたん';

export default {
  number: 'hBP03-002',
  ai: { roleTags: ['ramp', 'removal'], synergyWith: { names: [BOTAN_NAME] } },
  oshiSkill: {
    name: 'poi',
    aiSkip(engine, ownerIdx) {
      const p = engine.state.players[ownerIdx];
      if (!p.archive.some((c) => c.kind === 'cheer')) return true;
      return !engine._stagePositions(p).some((pos) =>
        pos.zone === 'back' && engine._nameIs(engine._holomemAt(p, pos).stack[0], BOTAN_NAME));
    },
    *run(ctx) {
      yield* ctx.sendCheerFromArchive({
        target: { zone: 'back', name: BOTAN_NAME },
        title: 'バックの〈獅白ぼたん〉に送るエールをアーカイブから選択',
      });
    },
  },
  spOshiSkill: {
    name: '狙撃',
    canUse(engine, ownerIdx) {
      const p = engine.state.players[ownerIdx];
      return !!p.center && engine._hasColor(p.center, '緑');
    },
    aiSkip(engine, ownerIdx) {
      const opp = engine.state.players[1 - ownerIdx];
      return !opp.center || engine._hasBloomLevel(opp.center, 'Debut');
    },
    ai: {
      value({ engine, opp }) {
        if (!opp.center || engine._hasBloomLevel(opp.center, 'Debut')) return -20;
        const rem = engine.effectiveHp(opp.center) - (opp.center.damage || 0);
        return rem <= 100 ? 85 : 42;
      },
    },
    *run(ctx) {
      yield* ctx.dealSpecialDamageTo({
        target: { zone: 'center', excludeLevel: 'Debut' },
        select: 'unique',
        amount: 100,
      });
    },
  },
};
