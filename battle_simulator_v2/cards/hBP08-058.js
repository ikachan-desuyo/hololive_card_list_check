/**
 * フワワ・アビスガード (hBP08-058) 青・2nd・HP200
 * アーツ「勝てるわけないでしょ！」(100): アーカイブ青エール1〜2枚を自#Adventに割り振り送付
 * アーツ「今度はこっちの番だよ！」(160): 推し青〈FUWAMOCO〉なら自エール2枚アーカイブ可→相手Debut以外に特殊50
 */
import { matchCard } from '../core/effects/matchers.js';

export default {
  number: 'hBP08-058',
  ai: { cheerGain: 2 },
  arts: {
    '勝てるわけないでしょ！': {
      *run(ctx) {
        yield* ctx.sendCheerFromArchive({
          match: { kind: 'cheer', color: '青' },
          target: { tag: 'Advent' },
          min: 1, max: 2, distribute: true,
          title: '#Adventホロメンに送る青エールをアーカイブから選択',
        });
      },
    },
    '今度はこっちの番だよ！': {
      *run(ctx) {
        if (!matchCard(ctx, ctx.player.oshi, { name: 'FUWAMOCO', color: '青' })) return;
        if (ctx.findHolomems('opp', { not: { level: 'Debut' } }).length === 0) return;
        const paid = yield* ctx.payCost({
          type: 'selfCheer', count: 2, optional: true,
          title: 'このホロメンのエール2枚をアーカイブして、相手のDebut以外のホロメン1人に特殊ダメージ50を与える？',
        });
        if (!paid.paid) return;
        yield* ctx.dealSpecialDamageTo({
          target: { not: { level: 'Debut' } }, amount: 50,
          title: '特殊ダメージ50を与える相手のDebut以外のホロメンを選択',
        });
      },
    },
  },
};
