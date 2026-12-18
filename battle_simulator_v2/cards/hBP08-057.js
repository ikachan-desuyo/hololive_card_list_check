/**
 * フワワ・アビスガード (hBP08-057) 青・1st・HP180
 * コラボエフェクト「木漏れ日のブランコ」: 自エール好きな枚数〈モココ〉1人に付け替え可→自エール8+なら自身アーツ+40
 * アーツ「寄り添うふたり」(30+): 赤エール付きなら+20
 */
import { getEffectiveCheerCount } from '../core/effects/matchers.js';

export default {
  number: 'hBP08-057',
  ai: { collabValue: () => 50 },
  collabEffect: {
    name: '木漏れ日のブランコ',
    *run(ctx) {
      if (ctx.findHolomems('self', { name: 'モココ・アビスガード' }).length > 0) {
        const dest = yield ctx.chooseHolomem({
          side: 'self', optional: true,
          filter: (e) => ctx.nameIs(e.top, 'モココ・アビスガード'),
          title: 'エールの付け替え先〈モココ・アビスガード〉を選択',
        });
        if (dest) {
          yield* ctx.moveCheers({
            to: { only: dest.holomem }, min: 0, max: 99, singleTarget: true, optional: true,
            title: `〈${dest.top.name}〉へ付け替えるエールを選択（好きな枚数・任意）`,
          });
        }
      }
      const cheerCount = ctx.holomems('self').reduce((s, e) => s + getEffectiveCheerCount(ctx, e.holomem), 0);
      if (cheerCount >= 8) {
        yield* ctx.buffHolomems({
          select: 'self', kind: 'artsPlus', amount: 40,
          description: `このターンの間、フワワ・アビスガードのアーツ+40（ステージのエール${cheerCount}枚）`,
        });
      }
    },
  },
  arts: {
    '寄り添うふたり': {
      dmgBonus: (ctx) => (ctx.sourceHolomem && ctx.cheerCountOfColor(ctx.sourceHolomem, '赤') > 0 ? 20 : 0),
    },
  },
};
