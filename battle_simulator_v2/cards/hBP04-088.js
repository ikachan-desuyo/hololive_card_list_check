/** ジジ・ムリン (hBP04-088) 無色・Spot */
export default {
  number: 'hBP04-088',
  ai: { roleTags: ['ramp'] },
  triggers: {
    *onDown(ctx) {
      if (ctx.state.turnPlayer === ctx.playerIdx || ctx.player.cheerDeck.length === 0) return;
      const entry = yield ctx.chooseHolomem({
        side: 'self',
        filter: { excludeSelf: true },
        title: 'エールデッキの上から1枚を送るホロメンを選択',
      });
      if (entry) ctx.sendCheerFromCheerDeckTop(entry.holomem);
    },
  },
};
