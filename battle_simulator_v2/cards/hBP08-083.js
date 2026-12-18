/**
 * 音乃瀬奏 (hBP08-083) 黄・2nd・HP190
 * ブルームエフェクト「テンション超アップ！」: 自エール総数<=相手ならアーカイブエール1〜2枚を自身へ送る
 * アーツ「奏オンステージ」(120+): 自エール総数>相手なら差×20
 */
import { getEffectiveCheerCount } from '../core/effects/matchers.js';

const stageCheerCount = (ctx, side) =>
  ctx.holomems(side).reduce((s, e) => s + getEffectiveCheerCount(ctx, e.holomem), 0);

export default {
  number: 'hBP08-083',
  ai: { bloomValue: 60, cheerGain: 2 },
  bloomEffect: {
    name: 'テンション超アップ！',
    *run(ctx) {
      if (stageCheerCount(ctx, 'self') > stageCheerCount(ctx, 'opp')) return;
      yield* ctx.sendCheerFromArchive({
        target: { self: true }, min: 1, max: 2, singleTarget: true,
        title: 'このホロメンに送るエールを選択',
      });
    },
  },
  arts: {
    '奏オンステージ': {
      dmgBonus: (ctx) => Math.max(0, stageCheerCount(ctx, 'self') - stageCheerCount(ctx, 'opp')) * 20,
    },
  },
};
