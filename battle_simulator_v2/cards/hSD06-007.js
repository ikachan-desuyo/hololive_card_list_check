/** 風真いろは (hSD06-007) 緑・2nd・HP180 */
import { getEffectiveCheerCount } from '../core/effects/matchers.js';

export default {
  number: 'hSD06-007',
  bloomEffect: {
    name: '元気をお届け',
    *run(ctx) {
      yield* ctx.healTargets({ target: { tag: '秘密結社holoX' }, amount: 30, count: 1, title: 'HP30回復する #秘密結社holoX ホロメンを選択' });
    },
  },
  arts: {
    '天才では？': {
      dmgBonus(ctx) {
        const total = ctx.holomems('self').reduce((sum, { holomem }) => sum + getEffectiveCheerCount(ctx, holomem), 0);
        return total >= 5 ? 50 : 0;
      },
    },
  },
};
