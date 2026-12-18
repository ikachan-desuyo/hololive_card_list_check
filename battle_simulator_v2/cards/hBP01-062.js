/** 小鳥遊キアラ (hBP01-062) 赤・Debut */
export default {
  number: 'hBP01-062',
  ai: {
    confirmValue: ({ engine, idx }) => (engine.state.players[idx].hand.length >= 2 ? 6 : -5),
  },
  arts: {
    'キッケリキー！': {
      *run(ctx) {
        const paid = yield* ctx.payCost({
          type: 'hand',
          count: 1,
          optional: true,
          title: '手札1枚をアーカイブしてこのアーツ+20しますか？',
        });
        if (paid.paid) ctx.addArtBonus(20, '手札1枚をアーカイブ');
      },
    },
  },
};
