/**
 * 水宮枢 (hBP08-052) 青・2nd・HP210
 * アーツ「元気の出るグミ」(70): 相手センターのバトン必要無色5+ならエールデッキ上1枚を自〈水宮枢〉へ
 */
export default {
  number: 'hBP08-052',
  arts: {
    '元気の出るグミ': {
      *run(ctx) {
        if (!ctx.opponent.center || ctx.batonCostCount(ctx.opponent.center, '無色') < 5) return;
        if (ctx.player.cheerDeck.length === 0) return;
        const targets = ctx.findHolomems('self', { name: '水宮枢' });
        if (targets.length === 0) return;
        const chosen = targets.length === 1
          ? targets[0]
          : yield ctx.chooseHolomem({
            side: 'self',
            filter: (e) => ctx.nameIs(e.top, '水宮枢'),
            title: 'エールデッキの上から1枚を送る〈水宮枢〉を選択',
          });
        if (chosen) ctx.sendCheerFromCheerDeckTop(chosen.holomem);
      },
    },
  },
};
