/**
 * 綺々羅々ヴィヴィ (hBP09-069) ホロメン・紫・2nd (HP: 200)
 * ギフト「12人目の選手」:
 *   相手の手札が7枚以上あるなら、このホロメンが受けるアーツダメージ-50。
 */
export default {
  number: 'hBP09-069',

  auraDamageDelta(src, target, _zone, engine, kind) {
    if (src !== target || kind !== 'arts') return 0;
    const ownerIdx = engine.state.players.findIndex((p) => engine._stageHolomems(p).includes(src));
    if (ownerIdx < 0) return 0;
    return engine.state.players[1 - ownerIdx].hand.length >= 7 ? -50 : 0;
  },

  ai: {
    roleTags: ['wall'],
    synergyWith: { names: ['綺々羅々ヴィヴィ'], tags: ['FLOW', 'GLOW'] },
  },
};
