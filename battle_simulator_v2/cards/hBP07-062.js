/**
 * シオリ・ノヴェラ (hBP07-062) 青・2nd・HP200
 * コラボエフェクト「A New Crime & A New Me」: 手札のサポート2枚アーカイブ可→自1人アーツ+50
 * アーツ「解き放たれた禁断の知識」(60+): アーカイブのエール1枚を自#Adventへ→推し〈シオリ・ノヴェラ〉＆自エール4+なら+100
 */
import { getEffectiveCheerCount } from '../core/effects/matchers.js';

export default {
  number: 'hBP07-062',
  ai: { collabValue: ({ player }) => (player.hand.filter((c) => c.kind === 'support').length >= 2 ? 45 : 0), cheerGain: 1 },
  collabEffect: {
    name: 'A New Crime & A New Me',
    *run(ctx) {
      const paid = yield* ctx.payCost({
        type: 'hand', match: { kind: 'support' }, count: 2, optional: true,
        title: '手札のサポートカード2枚をアーカイブしてホロメン1人のアーツ+50しますか？',
      });
      if (!paid.paid) return;
      yield* ctx.buffHolomems({
        target: {}, select: 'choose', kind: 'artsPlus', amount: 50,
        title: 'このターン アーツ+50するホロメンを選択',
      });
    },
  },
  arts: {
    '解き放たれた禁断の知識': {
      *run(ctx) {
        yield* ctx.sendCheerFromArchive({
          target: { tag: 'Advent' }, count: 1,
          title: '#Adventホロメンに送るエールを選択（アーカイブ）',
        });
      },
      dmgBonus(ctx) {
        if (!ctx.player.oshi || !ctx.nameIs(ctx.player.oshi, 'シオリ・ノヴェラ')) return 0;
        return ctx.sourceHolomem && getEffectiveCheerCount(ctx, ctx.sourceHolomem) >= 4 ? 100 : 0;
      },
    },
  },
};
