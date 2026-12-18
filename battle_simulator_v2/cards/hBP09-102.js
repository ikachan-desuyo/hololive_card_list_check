/**
 * ばんちょーダンス (hBP09-102) サポート・イベント・LIMITED
 * このカードは、自分の推しホロメンが〈轟はじめ〉でなければ使えない。
 * 自分のデッキの上から2枚をホロパワーにする。その後、自分のホロパワーを見る。
 * その中から1～2枚を手札に加える。そしてホロパワーをシャッフルする。（Q789）
 */
export default {
  number: 'hBP09-102',

  support: {
    canUse(ctx) {
      return ctx.nameIs(ctx.player.oshi, '轟はじめ')
        && (ctx.player.deck.length > 0 || ctx.player.holoPower.length > 0);
    },
    *run(ctx) {
      ctx.millToHoloPower(2);
      yield* ctx.lookHoloPowerAndPick({
        min: 1,
        max: 2,
        reveal: false,
        shuffle: true,
        dest: 'hand',
        title: 'ホロパワーから手札に加えるカードを選択',
      });
    },
  },

  ai: {
    roleTags: ['ramp', 'search'],
    synergyWith: { names: ['轟はじめ'], tags: ['ReGLOSS'] },
    playValue: 4,
  },
};
