/**
 * ムーナ・ホシノヴァ (hBP08-054) 青・2nd・HP200
 * ブルームエフェクト「この絆が私達！」: 推しが緑/青/黄ならアーカイブの青エールを自#ID1期生1〜3人に1枚ずつ送る
 * アーツ「ひとりじゃない、今は共に」(130): 自身エール3枚アーカイブ可→3ドロー
 */
import { matchCard } from '../core/effects/matchers.js';

export default {
  number: 'hBP08-054',
  ai: { bloomValue: ({ engine, player }) => (player.oshi && ['緑', '青', '黄'].some((col) => engine._hasColorCard(player.oshi, col)) && player.archive.some((c) => c.kind === 'cheer' && engine._hasColorCard(c, '青')) ? 65 : 0), cheerGain: 2 },
  bloomEffect: {
    name: 'この絆が私達！',
    *run(ctx) {
      if (!matchCard(ctx, ctx.player.oshi, { color: ['緑', '青', '黄'] })) return;
      yield* ctx.sendCheerFromArchive({
        match: { kind: 'cheer', color: '青' },
        target: { tag: 'ID1期生' },
        min: 1, max: 3, eachTarget: true,
        title: 'アーカイブから送る青エールを選択',
      });
    },
  },
  arts: {
    'ひとりじゃない、今は共に': {
      *run(ctx) {
        const paid = yield* ctx.payCost({
          type: 'selfCheer', count: 3, optional: true,
          title: 'このホロメンのエール3枚をアーカイブして、デッキを3枚引きますか？',
        });
        if (paid.paid) ctx.draw(3);
      },
    },
  },
};
