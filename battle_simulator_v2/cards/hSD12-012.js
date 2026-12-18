/** ネリッサ・レイヴンクロフト (hSD12-012) 紫・Debut・HP140 */
export default {
  number: 'hSD12-012',
  artsCostReduceAura(src, target, engine) {
    if (src !== target) return [];
    const ownerIdx = engine.state.players.findIndex((p) => engine._stageHolomems(p).includes(src));
    if (ownerIdx < 0 || engine.state.players[ownerIdx].life.length > 3) return [];
    return [{ color: '無色', amount: 2 }];
  },
};
