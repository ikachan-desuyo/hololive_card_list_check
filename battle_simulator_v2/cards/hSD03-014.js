/** おにぎりゃー (hSD03-014) サポート・ファン */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hSD03-014',
  attached: { hpPlus: () => 10 },
  attachRule: {
    canAttach: (h) => nameIs(null, h.stack[0], '猫又おかゆ'),
    unlimited: true,
  },
};
