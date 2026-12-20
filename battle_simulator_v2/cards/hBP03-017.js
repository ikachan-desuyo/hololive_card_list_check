/** 獅白ぼたん (hBP03-017) 緑・Debut */
export default {
  number: 'hBP03-017',
  ai: {
    synergyWith: { names: ['獅白ぼたん'] },
    confirmValue: ({ engine, idx }) => (engine.state.players[idx].cheerDeck.length > 0 ? 8 : -5),
    collabValue: ({ engine, player }) => (player.oshi && engine._nameIs(player.oshi, '獅白ぼたん') && player.cheerDeck.length > 0 ? 16 : 0),
  },
  collabEffect: {
    name: 'プリペア',
    *run(ctx) {
      if (!ctx.player.oshi || !ctx.nameIs(ctx.player.oshi, '獅白ぼたん') || ctx.player.cheerDeck.length === 0) return;
      const ok = yield ctx.confirm('プリペア: エールデッキの上から1枚をアーカイブしますか？（自分のホロメン1人のHP10回復）', 'アーカイブする', 'しない');
      if (!ok) return;
      const [top] = ctx.archiveCheerDeckTop(1);
      if (!top) return;
      ctx.flashReveal(top);
      const target = yield ctx.chooseHolomem({
        side: 'self',
        title: 'HP10回復する自分のホロメンを選択',
      });
      if (target) ctx.heal(target.holomem, 10);
    },
  },
};
