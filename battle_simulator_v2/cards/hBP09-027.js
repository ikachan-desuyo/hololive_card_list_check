/**
 * 白銀ノエル (hBP09-027) ホロメン・緑・1st (HP: 160)
 * ギフト「団長出陣！」:
 *   このホロメンのHPが減っていないなら、このホロメンが1stホロメンから受けるアーツダメージ-50。
 */
export default {
  number: 'hBP09-027',

  auraDamageDelta(src, target, _zone, engine, kind, attacker) {
    if (src !== target || kind !== 'arts') return 0;
    if ((src.damage || 0) > 0) return 0;
    if (!attacker || !engine._hasBloomLevel(attacker, '1st')) return 0;
    return -50;
  },

  ai: {
    roleTags: ['wall'],
    synergyWith: { names: ['白銀ノエル', '牛丼'], tags: ['3期生'] },
  },
};
