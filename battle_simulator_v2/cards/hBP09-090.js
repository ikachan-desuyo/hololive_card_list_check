/**
 * コラボパソコン (hBP09-090) サポート・アイテム
 * このカードは、自分のホロパワー1枚をアーカイブしなければ使えない。
 * 自分のデッキから、コラボエフェクトを持つ、自分の推しホロメンと同じカード名の
 * ホロメン1枚を公開し、手札に加える。そしてデッキをシャッフルする。
 */
export default {
  number: 'hBP09-090',

  support: {
    canUse(ctx) {
      return ctx.player.holoPower.length >= 1 && ctx.player.deck.length > 0;
    },
    *run(ctx) {
      const paid = yield* ctx.archiveHoloPowerTop(1);
      if (paid.length < 1) return;
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', hasCollabEffect: true, sameNameAs: 'oshi' },
        count: 1,
        reveal: true,
        shuffle: true,
        title: '手札に加えるコラボエフェクトを持つ推しと同名のホロメンを選択',
      });
    },
  },

  ai: {
    roleTags: ['search'],
    playValue: ({ player }) => (player.holoPower.length >= 2 && player.deck.length > 0 ? 4 : 0),
  },
};
