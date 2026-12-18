/** アーニャ・メルフィッサ (hBP04-077) 黄・1st */
export default {
  number: 'hBP04-077',
  ai: { roleTags: ['recycle'] },
  triggers: {
    *onDown(ctx) {
      if (ctx.state.turnPlayer === ctx.playerIdx) return;
      const h = ctx.sourceHolomem;
      if (!h || h.stack.length === 0) return;
      const card = yield ctx.chooseCard({ cards: [...h.stack], title: '手札に戻すホロメンカードを選択' });
      if (!card) return;
      const i = h.stack.indexOf(card);
      if (i !== -1) {
        h.stack.splice(i, 1);
        ctx.addToHand(card, { reveal: false });
      }
    },
  },
};
