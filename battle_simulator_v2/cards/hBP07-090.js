/**
 * 虎金妃笑虎 (hBP07-090) 黄・2nd・HP210
 * コラボエフェクト「ここで終わっちゃう虎じゃないんだ！」: アーカイブのエール2枚を自#FLOW#GLOW 1人に送れる
 * アーツ「ぶち上げる気合いだ！」(80+): このホロメンのエール1枚につき+20
 */
import { getEffectiveCheerCount } from '../core/effects/matchers.js';

export default {
  number: 'hBP07-090',
  ai: { collabValue: ({ engine, player }) => (player.archive.some((c) => c.kind === 'cheer') && engine._stageHolomems(player).some((h) => (h.stack[0].tags || []).includes('FLOW') && (h.stack[0].tags || []).includes('GLOW')) ? 60 : 0), cheerGain: 2 },
  collabEffect: {
    name: 'ここで終わっちゃう虎じゃないんだ！',
    *run(ctx) {
      if (!ctx.hasCards('archive', { kind: 'cheer' })) return;
      const target = yield ctx.chooseHolomem({
        side: 'self', optional: true,
        filter: (e) => ctx.hasTag(e.top, 'FLOW') && ctx.hasTag(e.top, 'GLOW'),
        title: 'エールを送る #FLOW #GLOW ホロメンを選択（任意）',
      });
      if (!target) return;
      yield* ctx.sendCheerFromArchive({
        target: { only: target.holomem },
        count: Math.min(2, ctx.countCards('archive', { kind: 'cheer' })),
        singleTarget: true,
        title: 'アーカイブから送るエールを選択',
      });
    },
  },
  arts: {
    'ぶち上げる気合いだ！': {
      dmgBonus: (ctx) => (ctx.sourceHolomem ? getEffectiveCheerCount(ctx, ctx.sourceHolomem) * 20 : 0),
    },
  },
};
