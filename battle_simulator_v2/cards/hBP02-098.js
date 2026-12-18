/** Death-sensei (hBP02-098) サポート・マスコット */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP02-098',
  ai: { synergyWith: { names: ['森カリオペ'] } },
  attached: {
    hpPlus() { return 20; },
    artsCostAllColorless(holomem, engine) {
      return nameIs(engine, holomem.stack[0], '森カリオペ');
    },
  },
};
