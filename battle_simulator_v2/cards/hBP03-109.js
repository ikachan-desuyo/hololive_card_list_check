/** Ruffians (hBP03-109) サポート・ファン */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP03-109',
  ai: { roleTags: ['ramp'], synergyWith: { names: ['フワワ・アビスガード', 'モココ・アビスガード'] } },
  attachRule: {
    canAttach: (h) => nameIs(null, h.stack[0], 'フワワ・アビスガード')
      || nameIs(null, h.stack[0], 'モココ・アビスガード'),
    unlimited: true,
  },
  triggers: {
    *onDown(ctx) {
      if (ctx.state.turnPlayer === ctx.playerIdx) return;
      yield* ctx.sendCheerFromArchive({
        match: { kind: 'cheer', color: '青' },
        target: { name: 'フワワ・アビスガード' },
        optional: true,
        title: '〈フワワ・アビスガード〉に送る青エールを選択（任意）',
      });
    },
  },
};
