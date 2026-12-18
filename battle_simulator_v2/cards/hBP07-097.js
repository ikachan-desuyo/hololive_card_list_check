/**
 * 時の支配者 -Promise- (hBP07-097) サポート・イベント・LIMITED
 * 条件: 自ステージ全員が#Promise
 * 効果: デッキから#Promiseホロメン2枚サーチ→ライフが相手未満なら自1人アーツ+20
 */
export default {
  number: 'hBP07-097',
  ai: { supportValue: () => 34 },
  support: {
    canUse(ctx) {
      const all = ctx.holomems('self');
      return all.length > 0 && all.every((e) => ctx.hasTag(e.top, 'Promise'))
        && (ctx.player.deck.length > 0 || ctx.player.life.length < ctx.opponent.life.length);
    },
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', tag: 'Promise' }, count: 2,
        title: '手札に加える #Promise のホロメンを選択（2枚）',
      });
      if (ctx.player.life.length < ctx.opponent.life.length) {
        yield* ctx.buffHolomems({
          target: {}, select: 'choose', kind: 'artsPlus', amount: 20,
          title: 'このターン、アーツ+20するホロメンを選択',
        });
      }
    },
  },
};
