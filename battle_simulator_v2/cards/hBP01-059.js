/** 鷹嶺ルイ (hBP01-059) 赤・1st */
export default {
  number: 'hBP01-059',
  ai: {
    roleTags: ['search'],
    confirmValue: ({ engine, idx }) => (engine.state.players[idx].hand.length >= 2 ? 12 : -5),
  },
  arts: {
    'Lui’s Party': {
      *run(ctx) {
        const paid = yield* ctx.payCost({
          type: 'hand',
          count: 1,
          optional: true,
          title: '手札1枚をアーカイブして、デッキからBuzz以外の1stホロメンを手札に加えますか？',
        });
        if (!paid.paid) return;
        yield* ctx.searchDeckToHand({
          match: { kind: 'holomen', level: '1st', buzz: false },
          title: '手札に加えるBuzz以外の1stホロメンを選択',
        });
      },
    },
  },
};
