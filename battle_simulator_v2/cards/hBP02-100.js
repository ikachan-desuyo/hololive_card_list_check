/** 白銀聖騎士団 (hBP02-100) サポート・ファン */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP02-100',
  ai: { roleTags: ['wall'], synergyWith: { names: ['白銀ノエル'] } },
  attached: { damageDelta() { return -10; } },
  attachRule: {
    canAttach: (h) => nameIs(null, h.stack[0], '白銀ノエル'),
    unlimited: true,
  },
};
