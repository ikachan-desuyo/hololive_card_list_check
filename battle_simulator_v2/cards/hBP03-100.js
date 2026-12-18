/** ペロ (hBP03-100) サポート・マスコット */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP03-100',
  ai: { synergyWith: { names: ['フワワ・アビスガード', 'モココ・アビスガード'] } },
  attached: {
    hpPlus() { return 20; },
    artsCostAllColorless(holomem, engine) {
      return nameIs(engine, holomem.stack[0], 'フワワ・アビスガード')
        || nameIs(engine, holomem.stack[0], 'モココ・アビスガード');
    },
  },
};
