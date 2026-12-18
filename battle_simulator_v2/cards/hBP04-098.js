/** 鍛冶ハンマー (hBP04-098) サポート・ツール */
import { hasBloomLevel } from '../core/effects/matchers.js';

export default {
  number: 'hBP04-098',
  ai: { roleTags: ['finisher'], synergyWith: { tags: ['ID3期生'] } },
  attached: {
    artsPlus(holomem, engine) {
      const is1stUp = hasBloomLevel(engine, holomem, '1st') || hasBloomLevel(engine, holomem, '2nd');
      return 10 + ((holomem.stack[0].tags || []).includes('ID3期生') && is1stUp ? 10 : 0);
    },
  },
};
