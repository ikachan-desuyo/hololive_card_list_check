/** 癒月ちょこ (hBP05-054) 紫・1st */
const isFoodEvent = (c) => c.kind === 'support' && c.supportType === 'イベント' && (c.tags || []).includes('食べ物');

export default {
  number: 'hBP05-054',
  ai: { roleTags: ['ramp'], synergyWith: { tags: ['食べ物'] } },
  artsCostReduceAura(src, target, engine) {
    if (src !== target) return [];
    const owner = engine.state.players.find((p) => engine._stageHolomems(p).includes(src));
    if (!owner) return [];
    return (owner.supportsPlayedThisTurn || []).filter(isFoodEvent).length >= 2
      ? [{ color: '無色', amount: 1 }]
      : [];
  },
};
