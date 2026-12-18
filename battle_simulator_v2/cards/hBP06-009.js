/** ラオーラ・パンテーラ (hBP06-009) 白・Debut */
export default {
  number: 'hBP06-009',
  ai: { roleTags: ['wall'] },
  auraDamageDelta: (src, _target, zone, engine) => (engine._zoneOf(src) === 'center' && zone === 'collab') ? -10 : 0,
};
