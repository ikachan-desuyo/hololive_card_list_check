/** すこん部 (hBP02-099) サポート・ファン */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP02-099',
  ai: { synergyWith: { names: ['白上フブキ'] } },
  attached: { hpPlus() { return 10; } },
  attachRule: {
    canAttach: (h) => nameIs(null, h.stack[0], '白上フブキ'),
    unlimited: true,
  },
};
