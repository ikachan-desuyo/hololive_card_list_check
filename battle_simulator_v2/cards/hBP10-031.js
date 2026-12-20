/** セシリア・イマーグリーン 1st（hBP10-031） */
export default {
  number: 'hBP10-031',
  bloomEffect: {
    name: '微睡みのトラウム',
    *run(ctx) {
      if (!ctx.nameIs(ctx.player.oshi, 'セシリア・イマーグリーン')) return;
      if (ctx.sourceHolomem) ctx.sourceHolomem.rested = true;
      yield* ctx.lookTopDeckAndPick({
        count: 2,
        pick: 1,
        upTo: false,
        dest: 'hand',
        rest: 'bottom',
        orderRest: false,
        revealPicked: false,
      });
    },
  },
  ai: { roleTags: ['draw'], synergyWith: { names: ['セシリア・イマーグリーン'] }, bloomValue: ({ engine, player }) => (player.oshi && engine._nameIs(player.oshi, 'セシリア・イマーグリーン') && player.deck.length > 0 ? 22 : 0), },
};
