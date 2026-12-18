/** 風真いろは (hSD06-005) 緑・1st・HP120 */
export default {
  number: 'hSD06-005',
  bloomEffect: {
    name: 'かざまとおでかけ',
    *run(ctx) {
      if (ctx.player.cheerDeck.length === 0) return;
      const target = yield ctx.chooseHolomem({ side: 'self', filter: { tag: '秘密結社holoX' }, title: 'エールを送る #秘密結社holoX ホロメンを選択' });
      if (target) ctx.sendCheerFromCheerDeckTop(target.holomem);
    },
  },
};
