/** スバルドダック (hBP04-104) サポート・マスコット */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP04-104',
  ai: { roleTags: ['wall', 'finisher'], synergyWith: { names: ['大空スバル'] } },
  attached: {
    hpPlus: () => 20,
    artsPlus(holomem, engine) {
      if (!nameIs(engine, holomem.stack[0], '大空スバル')) return 0;
      let total = 0;
      for (const p of engine.state.players) {
        for (const h of engine._stageHolomems(p)) total += h.cheers.length;
      }
      return total >= 10 ? 20 : 0;
    },
  },
};
