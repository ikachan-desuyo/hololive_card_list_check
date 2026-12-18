/** 座員 (hBP01-126) サポート・ファン */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP01-126',
  ai: { synergyWith: { names: ['尾丸ポルカ'] } },
  attached: {
    damageDelta() { return 10; },
    cheerSupply() { return [{ color: '赤' }]; },
  },
  attachRule: {
    canAttach: (h) => nameIs(null, h.stack[0], '尾丸ポルカ'),
    unlimited: true,
  },
};
