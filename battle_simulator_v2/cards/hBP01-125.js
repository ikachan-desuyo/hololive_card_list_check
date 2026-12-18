/** KFP (hBP01-125) サポート・ファン */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP01-125',
  ai: { roleTags: ['draw'], synergyWith: { names: ['小鳥遊キアラ'] } },
  attachRule: {
    canAttach: (h) => nameIs(null, h.stack[0], '小鳥遊キアラ'),
    unlimited: true,
  },
  triggers: {
    *onAttach(ctx) {
      if (ctx.fromZone !== 'hand') return;
      const paid = yield* ctx.payCost({
        type: 'hand',
        count: 1,
        optional: true,
        title: '手札1枚をアーカイブしてデッキを1枚引きますか？',
      });
      if (paid.paid) ctx.draw(1);
    },
  },
};
