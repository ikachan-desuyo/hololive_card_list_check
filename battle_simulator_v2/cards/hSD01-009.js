/** AZKi (hSD01-009) 緑・Debut・HP60 */
export default {
  number: 'hSD01-009',
  collabEffect: {
    name: '広がる地図',
    *run(ctx) {
      yield* ctx.rollDiceFlow({
        optional: true,
        branches: [
          {
            test: (v) => v <= 4,
            *run(c) {
              if (c.player.cheerDeck.length === 0) return;
              const entry = yield c.chooseHolomem({ side: 'self', filter: (e) => e.pos.zone === 'back', title: 'エールデッキの上から送るバックホロメンを選択' });
              if (entry) c.sendCheerFromCheerDeckTop(entry.holomem);
            },
          },
          {
            test: (v) => v === 1,
            *run(c) {
              const move = yield c.confirm('このホロメンをバックポジションに移動しますか？', '移動する', '移動しない');
              if (move && c.player.collab === c.sourceHolomem) c.moveToBack(c.sourceHolomem);
            },
          },
        ],
      });
    },
  },
};
