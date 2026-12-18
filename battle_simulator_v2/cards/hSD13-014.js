/** セシリア・イマーグリーン (hSD13-014) 無色・Spot・HP160 */
export default {
  number: 'hSD13-014',
  triggers: {
    *onEnter(ctx) {
      const self = ctx.sourceHolomem;
      if (!ctx.nameIs(self?.stack[0], 'セシリア・イマーグリーン')) return;
      if (!ctx.inSourceZone('center', 'collab')) return;
      const entered = ctx.enteredInfo?.holomem;
      if (!entered || !ctx.hasTag(entered.stack[0], 'Justice')) return;
      if (!ctx.isBloomLevel(entered, 'Debut') && !ctx.isBloomLevel(entered, 'Spot')) return;
      if (self._justiceMelodyUsedTurn === ctx.state.turn) return;
      self._justiceMelodyUsedTurn = ctx.state.turn;
      ctx.draw(1);
    },
  },
  arts: {
    '紅茶をどうぞ！': {
      *run(ctx) {
        if (ctx.player.cheerDeck.length === 0) return;
        const target = yield ctx.chooseHolomem({ side: 'self', filter: { tag: 'Justice' }, title: 'エールデッキの上から1枚を送る #Justice ホロメンを選択' });
        if (target) ctx.sendCheerFromCheerDeckTop(target.holomem);
      },
    },
  },
};
