/**
 * オーロ・クロニー (hBP07-054) 青・1st・Buzz・HP250
 * アーツ「I'm pretty shy…uwu」(50): エールデッキ上1枚を自#Promise Buzzへ送る
 */
export default {
  number: 'hBP07-054',
  ai: { cheerGain: 1 },
  arts: {
    "I'm pretty shy…uwu": {
      *run(ctx) {
        if (ctx.player.cheerDeck.length === 0) return;
        const target = yield ctx.chooseHolomem({
          side: 'self',
          filter: (e) => !!e.top.buzz && ctx.hasTag(e.top, 'Promise'),
          title: 'エールを送る #Promise Buzzホロメンを選択',
        });
        if (target) ctx.sendCheerFromCheerDeckTop(target.holomem);
      },
    },
  },
};
