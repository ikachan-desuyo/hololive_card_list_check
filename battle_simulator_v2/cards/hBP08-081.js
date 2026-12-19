/**
 * 音乃瀬奏 (hBP08-081) 黄・1st・HP150
 * ブルームエフェクト「音の饗宴」: アーカイブのエール1枚を自センター〈音乃瀬奏〉へ送る
 * アーツ「今年も伸び盛り」(40+): [センター限定]自エールが相手より1枚多い+20／2枚以上多い+40
 */
import { getEffectiveCheerCount } from '../core/effects/matchers.js';

export default {
  number: 'hBP08-081',
  ai: { bloomValue: ({ engine, player, holomem }) => (holomem && engine._zoneOf(holomem) === 'center' && player.archive.some((c) => c.kind === 'cheer') ? 55 : 0), cheerGain: 1 },
  bloomEffect: {
    name: '音の饗宴',
    *run(ctx) {
      yield* ctx.sendCheerFromArchive({
        target: { zone: 'center', name: '音乃瀬奏' }, count: 1,
        title: 'センターの〈音乃瀬奏〉に送るエールを選択',
      });
    },
  },
  arts: {
    '今年も伸び盛り': {
      dmgBonus(ctx) {
        if (!ctx.inSourceZone('center')) return 0;
        const own = ctx.holomems('self').reduce((s, e) => s + getEffectiveCheerCount(ctx, e.holomem), 0);
        const opp = ctx.holomems('opp').reduce((s, e) => s + getEffectiveCheerCount(ctx, e.holomem), 0);
        const diff = own - opp;
        return diff >= 2 ? 40 : (diff === 1 ? 20 : 0);
      },
    },
  },
};
