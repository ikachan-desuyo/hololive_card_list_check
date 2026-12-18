/** エリザベス・ローズ・ブラッドフレイム (hSD13-007) 赤・2nd・HP180 */
import { getEffectiveCheerCount } from '../core/effects/matchers.js';

export default {
  number: 'hSD13-007',
  auraHpPlus: (src, holomem, engine) => (src === holomem ? getEffectiveCheerCount({ engine }, src) * 10 : 0),
  arts: {
    '悪斬りのカデンツァ': {
      dmgBonus: (ctx) => getEffectiveCheerCount(ctx, ctx.sourceHolomem) * 20,
      *onDownDealt(ctx) {
        if (ctx.sourceHolomem) ctx.sendCheerFromCheerDeckTop(ctx.sourceHolomem);
      },
    },
  },
};
