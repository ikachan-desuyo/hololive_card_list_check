/** エリザベス・ローズ・ブラッドフレイム (hBP04-087) 無色・Spot */
import { hasBloomLevel } from '../core/effects/matchers.js';

export default {
  number: 'hBP04-087',
  ai: { roleTags: ['wall'] },
  auraDamageDelta(src, target, zone, engine) {
    if (engine._zoneOf(src) !== 'collab' || zone !== 'center') return 0;
    return hasBloomLevel(engine, target, 'Debut') ? -20 : 0;
  },
};
