/** ろぼさー (hBP03-110) サポート・ファン */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP03-110',
  ai: { synergyWith: { names: ['ロボ子さん'] } },
  attached: {
    artsPlus() { return -10; },
    cheerSupply() { return [{ color: '紫' }]; },
  },
  attachRule: {
    canAttach: (h) => nameIs(null, h.stack[0], 'ロボ子さん'),
    unlimited: true,
  },
};
