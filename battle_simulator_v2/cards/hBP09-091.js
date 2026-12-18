/**
 * あずいろ BESTIE DAYS (hBP09-091) サポート・イベント・LIMITED
 * このカードは、自分の推しホロメンが〈AZKi〉か〈風真いろは〉で、
 * 前の相手のターンに自分のホロメンがダウンしていなければ使えない。
 * 自分のデッキから、1st[〈AZKi〉と〈風真いろは〉]1枚ずつをステージに出す。
 * そしてデッキをシャッフルする。
 */
export default {
  number: 'hBP09-091',

  support: {
    canUse(ctx) {
      const oshi = ctx.player.oshi;
      const oshiOk = ctx.nameIs(oshi, 'AZKi') || ctx.nameIs(oshi, '風真いろは');
      return oshiOk
        && (ctx.player.downedCardsLastOppTurn || []).length === 0
        && ctx.player.deck.length > 0;
    },
    *run(ctx) {
      try {
        yield* ctx.searchDeckToStage({
          match: { kind: 'holomen', name: 'AZKi', level: '1st' },
          count: 1,
          reveal: true,
          shuffle: false,
          title: 'ステージに出す1st〈AZKi〉を選択',
        });
        yield* ctx.searchDeckToStage({
          match: { kind: 'holomen', name: '風真いろは', level: '1st' },
          count: 1,
          reveal: true,
          shuffle: false,
          title: 'ステージに出す1st〈風真いろは〉を選択',
        });
      } finally {
        ctx.shuffleDeck();
      }
    },
  },

  ai: {
    roleTags: ['search'],
    synergyWith: { names: ['AZKi', '風真いろは'], tags: ['0期生', '秘密結社holoX'] },
    playValue: ({ player }) => (player.back?.length <= 3 ? 6 : 3),
  },
};
