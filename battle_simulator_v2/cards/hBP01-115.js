/** 星街すいせいのマイク (hBP01-115) サポート・ツール */
export default {
  number: 'hBP01-115',
  ai: { synergyWith: { names: ['星街すいせい'] } },
  attached: {
    artsPlus() { return 10; },
  },
  triggers: {
    *onOpponentDown(ctx) {
      const host = ctx.sourceHolomem;
      const top = host?.stack[0];
      if (!top || !ctx.nameIs(top, '星街すいせい')) return;
      if (!ctx.isBloomLevel(host, '1st') && !ctx.isBloomLevel(host, '2nd')) return;
      if (ctx.player.cheerDeck.length > 0) ctx.sendCheerFromCheerDeckTop(host);
    },
  },
};
