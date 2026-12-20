/** パヴォリア・レイネ (hBP04-027) 緑・1st */
export default {
  number: 'hBP04-027',
  ai: { roleTags: ['ramp'], synergyWith: { names: ['クレイジー・オリー', 'アーニャ・メルフィッサ'] }, bloomValue: ({ engine, player }) => (player.cheerDeck.length > 0 && engine._stageHolomems(player).some((h) => engine._nameIs(h.stack[0], 'クレイジー・オリー') || engine._nameIs(h.stack[0], 'アーニャ・メルフィッサ')) ? 40 : 0), },
  bloomEffect: {
    name: 'HOLORO',
    *run(ctx) {
      if (ctx.player.cheerDeck.length === 0) return;
      const entry = yield ctx.chooseHolomem({
        side: 'self',
        filter: { name: ['クレイジー・オリー', 'アーニャ・メルフィッサ'] },
        title: 'エールを送る〈クレイジー・オリー〉/〈アーニャ・メルフィッサ〉を選択',
      });
      if (entry) ctx.sendCheerFromCheerDeckTop(entry.holomem);
    },
  },
};
