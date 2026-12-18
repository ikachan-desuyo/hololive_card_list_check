/** アーニャ・メルフィッサ (hBP06-082) 黄・2nd */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP06-082',
  ai: { roleTags: ['wall', 'recycle'], synergyWith: { names: ['アーニャ・メルフィッサ', '古代武器'] } },
  auraDamageDelta(src, target, zone, engine, kind) {
    if (kind !== 'arts' || engine._zoneOf(src) !== 'collab' || (zone !== 'center' && zone !== 'collab')) return 0;
    const owner = engine.state.players.find((p) => engine._stageHolomems(p).includes(src));
    if (!owner || !nameIs(engine, owner.oshi, 'アーニャ・メルフィッサ')) return 0;
    return target.attachments.some((a) => nameIs(engine, a, '古代武器')) ? -30 : 0;
  },
  arts: {
    '奇妙な来客': {
      *run(ctx) {
        const p = ctx.player;
        const usedMystery = p.usedOshiSkillThisTurn > 0
          && (p.oshi?.oshiSkills || []).some((s) => !s.sp && /神秘の儀式/.test(s.text || ''));
        if (!ctx.nameIs(p.oshi, 'アーニャ・メルフィッサ') || !usedMystery) return;
        yield* ctx.recoverArchiveToHand({
          match: { name: 'アーニャ・メルフィッサ' },
          min: 0,
          max: 3,
          optional: true,
          title: 'アーカイブの〈アーニャ・メルフィッサ〉を手札に戻す（最大3枚・任意）',
        });
      },
    },
  },
};
