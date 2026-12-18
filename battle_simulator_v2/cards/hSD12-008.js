/** 古石ビジュー (hSD12-008) 紫・Debut・HP110 */
import { getEffectiveCheerCount } from '../core/effects/matchers.js';

export default {
  number: 'hSD12-008',
  collabEffect: {
    name: '花売りの少女',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      const sum = (side) => ctx.holomems(side).reduce((s, { holomem }) => s + getEffectiveCheerCount(ctx, holomem), 0);
      const count = sum('self') + sum('opp');
      if (count > 0) ctx.draw(count);
    },
  },
};
