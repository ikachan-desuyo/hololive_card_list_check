/** ミオファ (hBP02-101) サポート・ファン */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP02-101',
  ai: { roleTags: ['draw'], synergyWith: { names: ['大神ミオ'] } },
  attachRule: {
    canAttach: (h) => nameIs(null, h.stack[0], '大神ミオ'),
    unlimited: true,
  },
  triggers: {
    *onDown(ctx) {
      if (ctx.state.turnPlayer !== ctx.playerIdx) ctx.draw(1);
    },
  },
};
