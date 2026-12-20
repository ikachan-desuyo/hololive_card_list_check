/** 響咲リオナ (hBP06-019) 白・1st */
export default {
  number: 'hBP06-019',
  ai: { roleTags: ['draw'], synergyWith: { names: ['響咲リオナ'] }, bloomValue: ({ engine, player }) => (player.oshi && engine._nameIs(player.oshi, '響咲リオナ') && player.deck.length > 0 ? 26 : 0), },
  bloomEffect: {
    name: 'ストイック負けず嫌い王',
    *run(ctx) {
      if (!ctx.nameIs(ctx.player.oshi, '響咲リオナ') || ctx.player.deck.length === 0) return;
      if (!(yield ctx.confirm('デッキの上から1枚をアーカイブして1枚引きますか？', 'する', 'やめる'))) return;
      yield* ctx.revealTopDeckAndProcess({ count: 1, useRevealBonus: false, match: () => true, dest: 'archive', rest: 'archive' });
      ctx.draw(1);
    },
  },
  arts: {
    '意外と熱血タイプ？': {
      *run(ctx) {
        yield* ctx.revealTopDeckAndProcess({ count: 1, useRevealBonus: false, match: () => true, dest: 'archive', rest: 'archive' });
      },
    },
  },
};
