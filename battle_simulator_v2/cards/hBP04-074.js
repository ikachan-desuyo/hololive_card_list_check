/** アーニャ・メルフィッサ (hBP04-074) 黄・Debut */
export default {
  number: 'hBP04-074',
  ai: { roleTags: ['wall'] },
  auraDamageDelta(src, target, zone, engine) {
    if (engine._zoneOf(src) !== 'center') return 0;
    return (src === target || zone === 'collab') ? -10 : 0;
  },
};
