/** ホロキャップ (hBP03-095) サポート・ツール */
export default {
  number: 'hBP03-095',
  ai: { roleTags: ['wall'] },
  attached: {
    hpPlus(holomem, engine) {
      return (engine?._hasBloomLevel(holomem, 'Debut') || engine?._hasBloomLevel(holomem, 'Spot')) ? 30 : 0;
    },
    damageImmune(holomem, zone, engine, kind, attacker) {
      if (kind !== 'special') return false;
      if (!engine._hasBloomLevel(holomem, 'Debut') && !engine._hasBloomLevel(holomem, 'Spot')) return false;
      const ownerIdx = engine.state.players.findIndex((p) => engine._stageHolomems(p).includes(holomem));
      if (ownerIdx < 0) return false;
      if (attacker) {
        const atkOwner = engine.state.players.findIndex((p) => engine._stageHolomems(p).includes(attacker));
        if (atkOwner >= 0) return atkOwner !== ownerIdx;
      }
      return engine.state.turnPlayer !== ownerIdx;
    },
  },
};
