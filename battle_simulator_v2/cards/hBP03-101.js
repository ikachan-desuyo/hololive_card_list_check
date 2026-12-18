/** ビビ (hBP03-101) サポート・マスコット */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP03-101',
  ai: { roleTags: ['removal'], synergyWith: { names: ['常闇トワ'] } },
  attached: {
    hpPlus() { return 20; },
    specialDmgPlus(sourceHolomem, _targetEntry, engine) {
      return nameIs(engine, sourceHolomem.stack[0], '常闇トワ') ? 10 : 0;
    },
  },
};
