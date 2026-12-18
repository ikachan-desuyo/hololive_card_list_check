/** カワイイスタジャン (hBP06-097) サポート・ツール */
export default {
  number: 'hBP06-097',
  ai: { roleTags: ['wall'] },
  attached: {
    hpPlus: (holomem) => holomem?.stack?.[0]?.buzz ? 30 : 0,
    damageImmune(holomem, _zone, engine) {
      if (!holomem?.stack?.[0]?.buzz || engine.state.step !== 'main') return false;
      const ownerIdx = engine.state.players.findIndex((p) => engine._stageHolomems(p).includes(holomem));
      return ownerIdx >= 0 && engine.state.turnPlayer !== ownerIdx;
    },
  },
};
