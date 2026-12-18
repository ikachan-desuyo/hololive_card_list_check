/** 白銀ノエル (hBP05-008) 白・Debut */
import { hasBloomLevel } from '../core/effects/matchers.js';

export default {
  number: 'hBP05-008',
  ai: { roleTags: ['wall'], synergyWith: { tags: ['3期生'] } },
  auraDamageDelta(src, target, zone, engine) {
    if (engine._zoneOf(src) !== 'collab' || zone !== 'center') return 0;
    return hasBloomLevel(engine, target, 'Debut') && (target.stack[0].tags || []).includes('3期生') ? -20 : 0;
  },
};
