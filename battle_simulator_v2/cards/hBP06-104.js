/** スバ友 (hBP06-104) サポート・ファン */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP06-104',
  ai: { roleTags: ['ramp'], synergyWith: { names: ['大空スバル'] } },
  attachRule: {
    canAttach: (holomem, engine) => nameIs(engine, holomem.stack[0], '大空スバル'),
    unlimited: true,
  },
  triggers: {
    *onDown(ctx) {
      if (ctx.state.turnPlayer === ctx.playerIdx || ctx.player.cheerDeck.length === 0) return;
      if (ctx.findHolomems('self', { name: '大空スバル' }).length === 0) return;
      const entry = yield ctx.chooseHolomem({
        side: 'self',
        filter: { name: '大空スバル' },
        title: 'エールデッキの上から1枚を送る〈大空スバル〉を選択',
        optional: true,
      });
      if (entry) ctx.sendCheerFromCheerDeckTop(entry.holomem);
    },
  },
};
