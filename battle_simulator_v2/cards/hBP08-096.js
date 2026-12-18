/**
 * 優しいモンスター (hBP08-096) サポート・イベント・LIMITED
 * 条件: 推し〈一条莉々華〉
 * 効果: デッキから〈一条莉々華〉と〈限界飯〉1枚ずつサーチ→アーカイブ〈限界飯〉3+なら自〈一条莉々華〉全員アーツ+50
 */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP08-096',
  support: {
    canUse: (ctx) => !!ctx.player.oshi && ctx.nameIs(ctx.player.oshi, '一条莉々華')
      && (ctx.player.deck.length > 0
        || (ctx.countCards('archive', { name: '限界飯' }) >= 3
          && ctx.findHolomems('self', { name: '一条莉々華' }).length > 0)),
    *run(ctx) {
      yield* ctx.searchDeckToHandEach({
        specs: [
          { match: { name: '一条莉々華' }, title: '手札に加える〈一条莉々華〉を選択' },
          { match: { name: '限界飯' }, title: '手札に加える〈限界飯〉を選択' },
        ],
      });
      const foodCount = ctx.countCards('archive', { name: '限界飯' });
      if (foodCount >= 3) {
        yield* ctx.buffHolomems({
          target: { name: '一条莉々華' }, kind: 'artsPlus', amount: 50,
          description: `このターン、自分の〈一条莉々華〉全員のアーツ+50（アーカイブの〈限界飯〉${foodCount}枚）`,
        });
      }
    },
  },
  ai: {
    supportValue({ engine, player }) {
      if (!player.oshi || !engine._nameIs(player.oshi, '一条莉々華')) return 0;
      let v = 0;
      if (player.deck.some((c) => nameIs(engine, c, '一条莉々華'))) v += 15;
      if (player.deck.some((c) => nameIs(engine, c, '限界飯'))) v += 15;
      const food = player.archive.filter((c) => nameIs(engine, c, '限界飯')).length;
      if (food >= 3 && engine._stageHolomems(player).some((h) => engine._nameIs(h.stack[0], '一条莉々華'))) v += 50;
      return v;
    },
  },
};
