/** こよりの助手くん (hBP04-105) サポート・ファン */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP04-105',
  ai: { roleTags: ['ramp'], synergyWith: { names: ['博衣こより'] } },
  attachRule: {
    canAttach: (holomem, engine) => nameIs(engine, holomem.stack[0], '博衣こより'),
    unlimited: true,
  },
  triggers: {
    *onAttach(ctx) {
      if (ctx.fromZone !== 'hand' && ctx.fromZone !== 'archive') return;
      const host = ctx.sourceHolomem;
      if (!host) return;
      yield* ctx.moveCheers({ to: { only: host }, count: 1, optional: true, excludeSameHost: true });
    },
  },
};
