/** ぽこべぇ (hSD06-012) サポート・マスコット */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hSD06-012',
  attached: {
    hpPlus: (holomem, engine) => (nameIs(engine, holomem.stack[0], '風真いろは') ? 30 : 10),
  },
};
