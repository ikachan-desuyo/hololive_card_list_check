/** ころねすきー (hBP03-111) サポート・ファン */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP03-111',
  ai: { synergyWith: { names: ['戌神ころね'] } },
  attachRule: {
    canAttach: (h) => nameIs(null, h.stack[0], '戌神ころね'),
    unlimited: true,
  },
  batonCostReduceAttached() {
    return [{ color: '無色', amount: 1 }];
  },
};
