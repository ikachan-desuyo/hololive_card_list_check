/** 儒烏風亭らでん (hSD15-004) 緑・Debut・HP90 */
export default {
  number: 'hSD15-004',
  collabEffect: {
    name: '一服朝っぱらでん',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond() || ctx.player.cheerDeck.length === 0) return;
      const entry = yield ctx.chooseHolomem({ side: 'self', filter: { zone: 'back' }, title: 'エールデッキの上から1枚を送るバックホロメンを選択' });
      if (entry) ctx.sendCheerFromCheerDeckTop(entry.holomem);
    },
  },
};
