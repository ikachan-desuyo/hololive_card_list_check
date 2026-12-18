/** エルフレンド (hSD07-015) サポート・ファン */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hSD07-015',
  attached: { hpPlus: () => 10 },
  attachRule: {
    canAttach: (h) => nameIs(null, h.stack[0], '不知火フレア'),
    unlimited: true,
  },
};
