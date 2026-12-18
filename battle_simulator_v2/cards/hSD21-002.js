/**
 * 熱千めら (hSD21-002) Debut・紫・#アソビ★まわり隊！
 * ギフト「防火対策 基礎！」:
 *   このホロメンが受けるアーツダメージ-10。
 */
export default {
  number: 'hSD21-002',
  auraDamageDelta(src, target, _zone, _engine, kind) {
    return src === target && kind === 'arts' ? -10 : 0;
  },
  ai: {
    roleTags: ['wall'],
    synergyWith: { tags: ['アソビ★まわり隊！'] },
  },
};
