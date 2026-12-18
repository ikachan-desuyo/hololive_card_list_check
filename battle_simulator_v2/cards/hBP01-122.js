/** ロゼ隊 (hBP01-122) サポート・ファン */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP01-122',
  ai: { roleTags: ['ramp'], synergyWith: { names: ['アキ・ローゼンタール'] } },
  attachRule: {
    canAttach: (h) => nameIs(null, h.stack[0], 'アキ・ローゼンタール'),
    unlimited: true,
  },
  triggers: {
    *onDown(ctx) {
      if (ctx.state.turnPlayer === ctx.playerIdx || ctx.player.cheerDeck.length === 0) return;
      const akis = ctx.holomems('self', { name: 'アキ・ローゼンタール' });
      let target = null;
      if (akis.length === 0) {
        target = ctx.sourceHolomem;
      } else if (akis.length === 1) {
        target = akis[0].holomem;
      } else {
        const chosen = yield ctx.chooseHolomem({
          side: 'self',
          filter: (e) => ctx.nameIs(e.top, 'アキ・ローゼンタール'),
          title: 'エールデッキの上から1枚を送る〈アキ・ローゼンタール〉を選択',
        });
        target = chosen ? chosen.holomem : akis[0].holomem;
      }
      if (target) ctx.sendCheerFromCheerDeckTop(target);
    },
  },
};
