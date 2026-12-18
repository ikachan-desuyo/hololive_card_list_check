/** 虎金妃笑虎 (hSD11-005) 黄・1st・HP160 */
import { getEffectiveCheerCount } from '../core/effects/matchers.js';

export default {
  number: 'hSD11-005',
  collabEffect: {
    name: 'FLOW GLOWのお笑い担当',
    *run(ctx) {
      yield* ctx.sendCheerFromArchive({
        target: { zone: 'back', allTags: ['FLOW', 'GLOW'] },
        count: 1, optional: true,
        title: 'アーカイブから#FLOW GLOWバックホロメンに送るエールを選択（任意）',
      });
    },
  },
  arts: {
    '百折不撓': {
      dmgBonus(ctx) {
        const total = ctx.holomems('self').reduce((s, { holomem }) => s + getEffectiveCheerCount(ctx, holomem), 0);
        return total >= 5 ? 20 : 0;
      },
    },
  },
};
