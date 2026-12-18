/**
 * We are ReGLOSS (hBP08-101) サポート・イベント・LIMITED
 * 条件: 自ステージ全員#ReGLOSS
 * 効果: デッキから#ReGLOSSホロメン2枚サーチ→自ホロメン数<相手なら1ドロー＆手札1枚アーカイブ
 */
export default {
  number: 'hBP08-101',
  ai: { supportValue: () => 34 },
  support: {
    canUse(ctx) {
      const stage = ctx.holomems('self');
      return stage.length > 0 && stage.every((e) => ctx.hasTag(e.top, 'ReGLOSS'))
        && (ctx.player.deck.length > 0 || (stage.length < ctx.holomems('opp').length && ctx.player.hand.length > 1));
    },
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', tag: 'ReGLOSS' }, count: 2,
        title: '手札に加える #ReGLOSS ホロメンを選択',
      });
      if (ctx.holomems('self').length < ctx.holomems('opp').length) {
        ctx.draw(1);
        yield* ctx.payCost({ type: 'hand', count: 1, title: 'アーカイブする手札1枚を選択' });
      }
    },
  },
};
