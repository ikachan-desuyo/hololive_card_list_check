/**
 * 音乃瀬奏 (hBP08-080) 黄・1st・HP170
 * ブルームエフェクト「ファイティングエール」: 自ステージエール総数>相手ならデッキから#ReGLOSS Debut1枚をステージへ (Q674)
 */
import { getEffectiveCheerCount } from '../core/effects/matchers.js';

export default {
  number: 'hBP08-080',
  ai: { bloomValue: 55 },
  bloomEffect: {
    name: 'ファイティングエール',
    *run(ctx) {
      const selfCheers = ctx.holomems('self').reduce((s, e) => s + getEffectiveCheerCount(ctx, e.holomem), 0);
      const oppCheers = ctx.holomems('opp').reduce((s, e) => s + getEffectiveCheerCount(ctx, e.holomem), 0);
      if (selfCheers <= oppCheers) return;
      yield* ctx.searchDeckToStage({
        match: { kind: 'holomen', level: 'Debut', tag: 'ReGLOSS' },
        count: 1,
        title: 'ステージに出す #ReGLOSS Debutホロメンを選択（任意）',
      });
    },
  },
};
