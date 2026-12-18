/** アーニャ・メルフィッサ (hBP04-078) 黄・2nd */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP04-078',
  ai: { roleTags: ['ramp', 'finisher'], synergyWith: { names: ['アーニャ・メルフィッサ', '古代武器'] } },
  artsCostReduceAura(src, target, engine) {
    const sz = engine._zoneOf(src);
    if ((sz !== 'center' && sz !== 'collab') || engine._zoneOf(target) !== 'center') return [];
    if (!nameIs(engine, target.stack[0], 'アーニャ・メルフィッサ')) return [];
    return target.attachments.some((a) => nameIs(engine, a, '古代武器')) ? [{ color: '黄', amount: 1 }] : [];
  },
};
