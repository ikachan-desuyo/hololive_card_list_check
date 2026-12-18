/**
 * Bloom＆Gloom (hBP08-105) サポート・マスコット
 * HP+20。〈IRyS〉に白エール＆紫エール両方付きならアーツ+20
 */
export default {
  number: 'hBP08-105',
  attached: {
    hpPlus: () => 20,
    artsPlus(holomem, engine) {
      if (!engine._nameIs(holomem.stack[0], 'IRyS')) return 0;
      const ownerIdx = engine.state.players.findIndex((p) => engine._stageHolomems(p).includes(holomem));
      const ctx = engine._effectContext(ownerIdx >= 0 ? ownerIdx : 0);
      return ctx.cheerCountOfColor(holomem, '白') > 0 && ctx.cheerCountOfColor(holomem, '紫') > 0 ? 20 : 0;
    },
  },
};
