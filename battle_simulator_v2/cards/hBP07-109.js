/**
 * Kronies (hBP07-109) サポート・ファン
 * アーツ+10。〈オーロ・クロニー〉のみ・何枚でも
 */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP07-109',
  attachRule: {
    canAttach: (h) => nameIs(null, h.stack[0], 'オーロ・クロニー'),
    unlimited: true,
  },
  attached: { artsPlus: () => 10 },
};
