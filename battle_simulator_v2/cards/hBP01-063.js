/** 小鳥遊キアラ (hBP01-063) 赤・Debut */
export default {
  number: 'hBP01-063',
  ai: {
    roleTags: ['search'],
    confirmValue: ({ engine, idx }) => {
      const p = engine.state.players[idx];
      return p.hand.length >= 1 && p.deck.length > 0 ? 6 : -10;
    },
    collabValue: ({ player }) => (player.center && (player.center.stack[0].tags || []).includes('トリ') && player.hand.length > 0 && player.deck.length > 0 ? 22 : 0),
  },
  collabEffect: {
    name: 'きわわの魔法',
    *run(ctx) {
      if (ctx.holomems('self', { zone: 'center', tag: 'トリ' }).length === 0) return;
      const paid = yield* ctx.payCost({
        type: 'hand',
        count: 1,
        optional: true,
        title: '手札1枚をアーカイブしてデッキからマスコットを手札に加えますか？',
      });
      if (!paid.paid) return;
      yield* ctx.searchDeckToHand({
        match: { supportType: 'マスコット' },
        title: '公開して手札に加えるマスコットを選択',
      });
    },
  },
};
