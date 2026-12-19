/**
 * ネリッサ・レイヴンクロフト (hBP07-076) 紫・1st・Buzz・HP260
 * コラボエフェクト「SUGOISUGOIDEKAI」: 推し〈ネリッサ・レイヴンクロフト〉なら1ドロー＆手札1枚をホロパワーへ
 * アーツ「あら、捕まえられちゃった！」(50+): ホロパワー1枚アーカイブ可→+30
 */
import { pushHoloPower } from '../core/zones.js';

export default {
  number: 'hBP07-076',
  ai: { collabValue: ({ engine, player }) => (player.deck.length > 0 && player.oshi && engine._nameIs(player.oshi, 'ネリッサ・レイヴンクロフト') ? 45 : 0) },
  collabEffect: {
    name: 'SUGOISUGOIDEKAI',
    *run(ctx) {
      if (!ctx.player.oshi || !ctx.nameIs(ctx.player.oshi, 'ネリッサ・レイヴンクロフト')) return;
      ctx.draw(1);
      if (ctx.player.hand.length === 0) return;
      const picked = yield ctx.chooseCard({ cards: [...ctx.player.hand], title: 'ホロパワーにする手札1枚を選択' });
      if (!picked) return;
      ctx.removeFromHand(picked);
      pushHoloPower(ctx.player, picked);
      ctx.log(`手札1枚をホロパワーにした（ホロパワー${ctx.player.holoPower.length}）`);
    },
  },
  arts: {
    'あら、捕まえられちゃった！': {
      *run(ctx) {
        const paid = yield* ctx.payCost({
          type: 'holoPower', count: 1, optional: true,
          title: 'ホロパワー1枚をアーカイブしてこのアーツ+30しますか？',
        });
        if (paid.paid) ctx.addArtBonus(30, 'ホロパワー1枚アーカイブ');
      },
    },
  },
};
