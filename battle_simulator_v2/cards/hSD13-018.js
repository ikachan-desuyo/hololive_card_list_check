/** Popo (hSD13-018) サポート・マスコット */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hSD13-018',
  attached: {
    hpPlus: () => 20,
    artsPlus: (holomem, engine) =>
      nameIs(engine, holomem.stack[0], 'ジジ・ムリン') && ((holomem.stack.length || 1) - 1) === 0 ? 20 : 0,
  },
};
