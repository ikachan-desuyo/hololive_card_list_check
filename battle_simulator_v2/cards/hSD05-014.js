/** ばんぺん (hSD05-014) サポート・マスコット */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hSD05-014',
  attached: {
    artsPlus: () => 10,
    hpPlus: (holomem, engine) => (nameIs(engine, holomem.stack[0], '轟はじめ') ? 20 : 0),
  },
};
