/**
 * 百灯キョーコ (hSD20-007) 2nd・赤・#アソビ★まわり隊！
 * ギフト「情熱系ヒーローポリス」:
 *   [センターポジション限定]自分のコラボホロメンのアーツ+20。
 * アーツ「『最強』担当」150+:
 *   自分のステージにエールが6枚以上あるなら、このアーツ+50。
 */
import { findStageOwnerIdx } from '../core/zones.js';

export default {
  number: 'hSD20-007',
  auraArtsPlus(src, target, engine) {
    const ownerIdx = findStageOwnerIdx(engine.state, src);
    if (ownerIdx < 0) return 0;
    const p = engine.state.players[ownerIdx];
    if (p.center !== src || p.collab !== target) return 0;
    return 20;
  },
  arts: {
    '「最強」担当': {
      dmgBonus(ctx) {
        const total = ctx.holomems('self').reduce(
          (sum, e) => sum + (ctx.engine._cheerCountValue ? ctx.engine._cheerCountValue(e.holomem, ctx.playerIdx) : e.holomem.cheers.length),
          0,
        );
        return total >= 6 ? 50 : 0;
      },
    },
  },
  ai: {
    bloomValue: ({ engine, player, holomem }) => (holomem && engine._zoneOf(holomem) === 'center' && player.collab ? 20 : 0),
    roleTags: ['finisher'],
    synergyWith: { tags: ['アソビ★まわり隊！'] },
  },
};
