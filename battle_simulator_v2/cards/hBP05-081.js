/** 白銀ノエルのメイス (hBP05-081) サポート・ツール */
import { hasBloomLevel, nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP05-081',
  ai: { roleTags: ['finisher'], synergyWith: { names: ['白銀ノエル'] } },
  attached: {
    artsPlus(holomem, engine) {
      const is1stUp = hasBloomLevel(engine, holomem, '1st') || hasBloomLevel(engine, holomem, '2nd');
      return 10 + (nameIs(engine, holomem.stack[0], '白銀ノエル') && is1stUp && holomem.cheers.length >= 3 ? 20 : 0);
    },
  },
};
