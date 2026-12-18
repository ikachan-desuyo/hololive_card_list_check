/** ありよりのアリゲーター (hSD14-011) サポート・マスコット */
export default {
  number: 'hSD14-011',
  attached: { hpPlus: () => 10 },
  triggers: {
    *onOpponentDown(ctx) {
      if (!ctx.nameIs(ctx.sourceHolomem?.stack[0], '白上フブキ')) return;
      if (ctx.player.cheerDeck.length === 0) return;
      const entry = yield ctx.chooseHolomem({ side: 'self', title: 'エールを送る自分のホロメンを選択' });
      if (entry) ctx.sendCheerFromCheerDeckTop(entry.holomem);
    },
  },
};
