/**
 * 音乃瀬奏 (hBP08-082) 黄・2nd・HP190
 * コラボエフェクト「めでたい日なのに……」: 自エール総数>相手なら自身アーツ+40
 */
import { getEffectiveCheerCount } from '../core/effects/matchers.js';

export default {
  number: 'hBP08-082',
  ai: { collabValue: () => 45 },
  collabEffect: {
    name: 'めでたい日なのに……',
    *run(ctx) {
      const own = ctx.holomems('self').reduce((s, e) => s + getEffectiveCheerCount(ctx, e.holomem), 0);
      const opp = ctx.holomems('opp').reduce((s, e) => s + getEffectiveCheerCount(ctx, e.holomem), 0);
      if (own <= opp) return;
      yield* ctx.buffHolomems({
        select: 'self', kind: 'artsPlus', amount: 40,
        description: `このターンの間、${ctx.sourceHolomem.stack[0].name}のアーツ+40`,
      });
    },
  },
};
