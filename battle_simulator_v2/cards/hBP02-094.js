/** Tatang (hBP02-094) サポート・マスコット */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP02-094',
  ai: { synergyWith: { names: ['パヴォリア・レイネ'] } },
  attached: {
    artsPlus() { return 10; },
    hpPlus(holomem, engine) {
      return nameIs(engine, holomem.stack[0], 'パヴォリア・レイネ') ? 30 : 0;
    },
  },
};
