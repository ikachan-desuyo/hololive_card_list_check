/** パヴォリア・レイネ (hBP04-027) 緑・1st */
export default {
  number: 'hBP04-027',
  ai: { roleTags: ['ramp'], synergyWith: { names: ['クレイジー・オリー', 'アーニャ・メルフィッサ'] } },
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
