/**
 * アイラニ・イオフィフティーン (hBP07-031) 緑・Buzz・1st・HP240
 * ブルームエフェクト「この輝きが私達！」: ホロパワー上2枚アーカイブ可→2ドロー (LIFO 4.15)
 * アーツ「ひとつになる声」(50): 推しの色が緑/青/黄ならデッキ上1枚をホロパワーへ
 */
import { matchCard } from '../core/effects/matchers.js';

export default {
  number: 'hBP07-031',
  ai: { bloomValue: ({ player }) => (player.holoPower.length >= 2 && player.deck.length >= 2 ? 55 : 0) },
  bloomEffect: {
    name: 'この輝きが私達！',
    *run(ctx) {
      const paid = yield* ctx.payCost({
        type: 'holoPower', count: 2, optional: true,
        title: 'ホロパワーの上から2枚をアーカイブしてデッキを2枚引きますか？',
      });
      if (paid.paid) ctx.draw(2);
    },
  },
  arts: {
    'ひとつになる声': {
      *run(ctx) {
        if (!matchCard(ctx, ctx.player.oshi, { color: ['緑', '青', '黄'] })) return;
        ctx.millToHoloPower(1);
      },
    },
  },
};
