/**
 * いたずらなRuffians (hBP08-108) サポート・ファン
 * HP+10。相手ターンダウン時、赤エール付きなら1ドロー。〈フワワ〉/〈モココ〉のみ・何枚でも (別名 FUWAMOCO 対応)
 */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP08-108',
  attachRule: {
    canAttach: (h) => nameIs(null, h.stack[0], 'フワワ・アビスガード') || nameIs(null, h.stack[0], 'モココ・アビスガード'),
    unlimited: true,
  },
  attached: { hpPlus: () => 10 },
  triggers: {
    *onDown(ctx) {
      if (ctx.state.turnPlayer === ctx.playerIdx) return;
      if (ctx.sourceHolomem && ctx.cheerCountOfColor(ctx.sourceHolomem, '赤') > 0) ctx.draw(1);
    },
  },
};
