/** 獅白ぼたん (hBP03-020) 緑・1st */
export default {
  number: 'hBP03-020',
  ai: { roleTags: ['ramp'], synergyWith: { names: ['獅白ぼたん'] }, bloomValue: ({ engine, player }) => (player.cheerDeck.length > 0 && player.back.some((h) => engine._nameIs(h.stack[0], '獅白ぼたん')) ? 42 : 0), },
  bloomEffect: {
    name: 'SSSSR',
    *run(ctx) {
      if (ctx.player.cheerDeck.length === 0) return;
      const target = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => e.pos.zone === 'back' && ctx.nameIs(e.top, '獅白ぼたん'),
        title: 'エールを送るバックの〈獅白ぼたん〉を選択',
      });
      if (target) ctx.sendCheerFromCheerDeckTop(target.holomem);
    },
  },
};
