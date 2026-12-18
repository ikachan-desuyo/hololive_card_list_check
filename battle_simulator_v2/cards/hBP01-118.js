/** あん肝 (hBP01-118) サポート・マスコット */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP01-118',
  ai: { synergyWith: { names: ['ときのそら'] } },
  attached: {
    hpPlus() { return 10; },
    cheerSupply(holomem, engine) {
      return nameIs(engine, holomem.stack[0], 'ときのそら') ? [{ color: '白' }] : [];
    },
  },
};
