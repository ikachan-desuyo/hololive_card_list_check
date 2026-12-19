/**
 * 角巻わため (hBP07-011) 白・1st・HP140
 * ブルームエフェクト「グルグルシープ」[T1]: デッキから1st〈角巻わため〉1枚サーチ
 * アーツ「これボタン弾けちゃうよぉ」(70): 白エール2+なら無色-1
 */
import { getEffectiveCheerCount, getCheerEffectiveColors } from '../core/effects/matchers.js';

export default {
  number: 'hBP07-011',
  ai: { bloomValue: ({ player }) => (player.deck.length > 0 ? 55 : 0) },
  bloomEffect: {
    name: 'グルグルシープ',
    *run(ctx) {
      yield* ctx.withOncePerTurn('hBP07-011:グルグルシープ', function* () {
        yield* ctx.searchDeckToHand({
          match: { kind: 'holomen', level: '1st', name: '角巻わため' },
          count: 1,
          title: '手札に加える 1stホロメン〈角巻わため〉を選択',
        });
      });
    },
  },
  arts: {
    'これボタン弾けちゃうよぉ': {},
  },
  artsCostReduceAura(src, target, engine) {
    if (src !== target) return [];
    const ownerIdx = engine.state.players.findIndex((pl) => engine._stageHolomems(pl).includes(src));
    const ctx = engine._effectContext(ownerIdx >= 0 ? ownerIdx : 0);
    const white = getEffectiveCheerCount(ctx, src, (c) => getCheerEffectiveColors(ctx, src, c).has('白'));
    return white >= 2 ? [{ color: '無色', amount: 1 }] : [];
  },
};
