/** ミテイル (hBP02-093) サポート・マスコット */
export default {
  number: 'hBP02-093',
  ai: { roleTags: ['wall'], synergyWith: { names: ['白上フブキ'] } },
  attached: {
    hpPlus() { return 20; },
    damageImmune(holomem, zone, engine, _kind, attacker) {
      if (!engine._nameIs(holomem.stack[0], '白上フブキ') || zone !== 'back') return false;
      const ownerIdx = engine.state.players.findIndex((p) => engine._stageHolomems(p).includes(holomem));
      if (ownerIdx < 0) return false;
      if (attacker) {
        const atkOwnerIdx = engine.state.players.findIndex((p) => engine._stageHolomems(p).includes(attacker));
        if (atkOwnerIdx >= 0) return atkOwnerIdx !== ownerIdx;
      }
      return engine.state.turnPlayer !== ownerIdx;
    },
  },
};
