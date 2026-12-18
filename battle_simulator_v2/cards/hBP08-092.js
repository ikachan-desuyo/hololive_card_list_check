/**
 * 思い出のドーナツショップ (hBP08-092) サポート・イベント・LIMITED
 * デッキから〈フワワ〉と〈モココ〉1枚ずつサーチ（4.1.2.3 & Q751）→ライフ負けなら相手1人に特殊20
 */
export default {
  number: 'hBP08-092',
  ai: { supportValue: () => 34 },
  support: {
    canUse: (ctx) => ctx.player.deck.length > 0
      || (ctx.player.life.length < ctx.opponent.life.length && ctx.holomems('opp').length > 0),
    *run(ctx) {
      yield* ctx.searchDeckToHandEach({
        specs: [
          { match: { kind: 'holomen', name: 'フワワ・アビスガード' }, title: '手札に加える〈フワワ・アビスガード〉を選択' },
          { match: { kind: 'holomen', name: 'モココ・アビスガード' }, title: '手札に加える〈モココ・アビスガード〉を選択' },
        ],
      });
      if (ctx.player.life.length < ctx.opponent.life.length) {
        yield* ctx.dealSpecialDamageTo({
          target: {}, amount: 20,
          title: '特殊ダメージ20を与える相手ホロメンを選択',
        });
      }
    },
  },
};
