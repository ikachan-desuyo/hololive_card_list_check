/** アイラニ・イオフィフティーン (hBP05-020) 緑・Debut */
export default {
  number: 'hBP05-020',
  ai: { roleTags: ['ramp'], synergyWith: { tags: ['ID1期生'] } },
  collabEffect: {
    name: '過去・今・未来の私と君へ',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond() || ctx.player.cheerDeck.length === 0) return;
      const entry = yield ctx.chooseHolomem({
        side: 'self',
        filter: { tag: 'ID1期生' },
        title: 'エールデッキの上から1枚を送る #ID1期生 ホロメンを選択',
      });
      if (entry) ctx.sendCheerFromCheerDeckTop(entry.holomem);
    },
  },
};
