/** 大空スバル (hBP04-068) 黄・Debut */
import { hasBloomLevel } from '../core/effects/matchers.js';

export default {
  number: 'hBP04-068',
  ai: { roleTags: ['wall'] },
  auraDamageDelta(src, target, zone, engine, kind, attacker) {
    if (src !== target || (zone !== 'center' && zone !== 'collab') || !attacker) return 0;
    return hasBloomLevel(engine, attacker, '1st') ? -20 : 0;
  },
};
