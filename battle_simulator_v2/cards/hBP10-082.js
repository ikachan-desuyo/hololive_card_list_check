/** 虎金妃笑虎 Debut（hBP10-082） */
export default {
  number: 'hBP10-082',
  collabEffect: {
    name: '虎と繋がりたい',
    *run(ctx) {
      if (!ctx.nameIs(ctx.player.oshi, '虎金妃笑虎')) return;
      if (ctx.player.cheerDeck.length === 0) return;
      // actions.js の payCost('cheerDeckTop') は optional を無視するため、明示 confirm で任意化する
      const ok = yield ctx.confirm(
        'エールデッキの上から1枚をアーカイブして1枚引きますか？',
        'アーカイブする',
        'しない',
      );
      if (!ok) return;
      const archived = ctx.archiveCheerDeckTop(1);
      if (archived.length >= 1) ctx.draw(1);
    },
  },
  ai: { roleTags: ['draw'], synergyWith: { names: ['虎金妃笑虎'], tags: ['FLOW', 'GLOW'] }, collabValue: ({ engine, player }) => (player.oshi && engine._nameIs(player.oshi, '虎金妃笑虎') && player.cheerDeck.length > 0 && player.deck.length > 0 ? 22 : 0), },
};
