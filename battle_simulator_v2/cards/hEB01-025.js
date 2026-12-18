/**
 * サマーパソコン (hEB01-025) サポート・アイテム
 *
 * 自分のライフが2以上なら、自分のデッキから、#サマーを持つDebutホロメン1枚をステージに出す。
 * そしてデッキをシャッフルする。
 * 自分のライフが1なら、自分のデッキから、#サマーを持つホロメン1枚を公開し、手札に加える。
 * そしてデッキをシャッフルする。
 */
export default {
  number: 'hEB01-025',
  support: {
    canUse(ctx) {
      if (ctx.player.deck.length === 0) return false;
      if (ctx.player.life.length === 1) return true;
      return ctx.player.life.length >= 2 && ctx.engine._stageCount(ctx.player) < 6;
    },
    *run(ctx) {
      if (ctx.player.life.length >= 2) {
        yield* ctx.searchDeckToStage({
          match: { kind: 'holomen', tag: 'サマー', level: 'Debut' },
          count: 1,
          reveal: true,
          shuffle: true,
        });
      } else if (ctx.player.life.length === 1) {
        yield* ctx.searchDeckToHand({
          match: { kind: 'holomen', tag: 'サマー' },
          count: 1,
          reveal: true,
          shuffle: true,
        });
      }
    },
  },
  ai: {
    playValue: 55,
    freePlay: true,
    roleTags: ['search'],
    synergyWith: { tags: ['サマー'] },
  },
};
