/** だいふく (hBP04-101) サポート・マスコット */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP04-101',
  ai: { roleTags: ['wall', 'finisher'], synergyWith: { names: ['雪花ラミィ'] } },
  attached: {
    artsPlus: () => 10,
    hpPlus: (holomem, engine) => nameIs(engine, holomem.stack[0], '雪花ラミィ') ? 20 : 0,
  },
};
