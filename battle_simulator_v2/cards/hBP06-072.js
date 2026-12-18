/** 夏色まつり (hBP06-072) 黄・Debut */
import { hasBloomLevel } from '../core/effects/matchers.js';

export default {
  number: 'hBP06-072',
  ai: { roleTags: ['wall'] },
  auraDamageDelta: (src, target, _zone, engine, kind, attacker) =>
    (src === target && kind === 'arts' && attacker && hasBloomLevel(engine, attacker, '1st')) ? -30 : 0,
};
