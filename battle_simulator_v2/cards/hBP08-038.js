/**
 * モココ・アビスガード (hBP08-038) 赤・2nd・HP190
 * コラボエフェクト「魔法の武器だもん！」: 推しが青〈FUWAMOCO〉ならアーカイブの#Adventホロメン1枚を手札へ
 */
import { matchCard } from '../core/effects/matchers.js';

export default {
  number: 'hBP08-038',
  ai: { collabValue: () => 55 },
  collabEffect: {
    name: '魔法の武器だもん！',
    *run(ctx) {
      if (!ctx.player.oshi || !matchCard(ctx, ctx.player.oshi, { name: 'FUWAMOCO', color: '青' })) return;
      yield* ctx.recoverArchiveToHand({
        match: { kind: 'holomen', tag: 'Advent' }, count: 1,
        title: 'アーカイブの#Adventホロメン1枚を手札に戻す',
      });
    },
  },
};
