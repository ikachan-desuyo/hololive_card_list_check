/**
 * 古石ビジュー (hBP07-075) 紫・2nd・HP200
 * ギフト「闇夜のハンター」: 対象が自アーカイブのエールと同色の相手ホロメンなら軽減されない
 * アーツ「CODE:81800」(70+): エール3+ならお互いのアーカイブのエール1枚につき+10
 */
import { getEffectiveCheerCount, matchCard } from '../core/effects/matchers.js';

export default {
  number: 'hBP07-075',
  arts: {
    'CODE:81800': {
      dmgBonus(ctx) {
        if (!ctx.sourceHolomem || getEffectiveCheerCount(ctx, ctx.sourceHolomem) < 3) return 0;
        const total = ctx.countCards('archive', { kind: 'cheer' }, 'self')
          + ctx.countCards('archive', { kind: 'cheer' }, 'opp');
        return total * 10;
      },
      damageNotReduced(ctx, target) {
        if (!target) return false;
        return ctx.player.archive.some(
          (c) => c.kind === 'cheer' && matchCard(ctx, target.stack[0], { sameColorAs: c }, { holomem: target }),
        );
      },
    },
  },
};
