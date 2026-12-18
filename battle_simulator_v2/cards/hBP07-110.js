/**
 * ねっ子 (hBP07-110) サポート・ファン
 * [T1] Bloomレベル上昇時に1ドロー。〈桃鈴ねね〉のみ・何枚でも
 */
import { nameIs } from '../core/effects/matchers.js';

const RANK = { Debut: 0, '1st': 1, '2nd': 2 };

export default {
  number: 'hBP07-110',
  attachRule: {
    canAttach: (h) => nameIs(null, h.stack[0], '桃鈴ねね'),
    unlimited: true,
  },
  triggers: {
    *onBloom(ctx) {
      const host = ctx.sourceHolomem;
      const top = host?.stack?.[0];
      const prev = host?.stack?.[1];
      if (!top || !prev) return;
      if ((RANK[top.bloomLevel] ?? 0) <= (RANK[prev.bloomLevel] ?? 0)) return;
      const key = ctx.sourceCard || 'hBP07-110:draw';
      yield* ctx.withOncePerTurn(key, (c) => { c.draw(1); });
    },
  },
};
