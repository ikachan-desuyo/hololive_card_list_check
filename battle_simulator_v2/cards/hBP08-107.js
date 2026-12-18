/**
 * Otomo (hBP08-107) サポート・ファン
 * アーツ+10。手札かアーカイブから付けた時、付け先をアクティブかお休み。〈セシリア・イマーグリーン〉のみ・何枚でも
 */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP08-107',
  attachRule: {
    canAttach: (h) => nameIs(null, h.stack[0], 'セシリア・イマーグリーン'),
    unlimited: true,
  },
  attached: { artsPlus: () => 10 },
  triggers: {
    *onAttach(ctx) {
      if (ctx.fromZone !== 'hand' && ctx.fromZone !== 'archive') return;
      const host = ctx.sourceHolomem;
      if (!host) return;
      const active = yield ctx.confirm(`${host.stack[0].name} をどちらにしますか？`, 'アクティブにする', 'お休みさせる');
      if (active) {
        ctx.setActive(host);
      } else if (!host.rested) {
        host.rested = true;
        ctx.log(`${host.stack[0].name} をお休みさせた`);
      }
    },
  },
};
