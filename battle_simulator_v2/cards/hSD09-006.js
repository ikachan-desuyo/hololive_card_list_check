/** 兎田ぺこら (hSD09-006) 緑・Debut・HP90 */
export default {
  number: 'hSD09-006',
  collabEffect: {
    name: 'あんたたち働くぺこー！',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond() || ctx.player.cheerDeck.length === 0) return;
      const target = yield ctx.chooseHolomem({ side: 'self', filter: { tag: '3期生' }, title: 'エールデッキの上から1枚を送る #3期生 ホロメンを選択' });
      if (target) ctx.sendCheerFromCheerDeckTop(target.holomem);
    },
  },
};
