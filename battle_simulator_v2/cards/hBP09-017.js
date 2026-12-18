/**
 * 轟はじめ (hBP09-017) ホロメン・白・1st (HP: 160)
 * ギフト「喧騒の中の密事」:
 *   このホロメンが受けるアーツダメージ-30。
 */
export default {
  number: 'hBP09-017',

  auraDamageDelta(src, target, _zone, _engine, kind) {
    if (src !== target || kind !== 'arts') return 0;
    return -30;
  },

  ai: {
    roleTags: ['wall'],
    synergyWith: { names: ['轟はじめ'], tags: ['ReGLOSS'] },
  },
};
