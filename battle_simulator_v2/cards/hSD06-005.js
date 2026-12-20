/** 風真いろは (hSD06-005) 緑・1st・HP120 */
export default {
  number: 'hSD06-005',
  ai: { bloomValue: ({ engine, player }) => (player.cheerDeck.length > 0 && engine._stageHolomems(player).some((h) => (h.stack[0].tags || []).includes('秘密結社holoX')) ? 40 : 0) },
  bloomEffect: {
    name: 'かざまとおでかけ',
    *run(ctx) {
      if (ctx.player.cheerDeck.length === 0) return;
      const target = yield ctx.chooseHolomem({ side: 'self', filter: { tag: '秘密結社holoX' }, title: 'エールを送る #秘密結社holoX ホロメンを選択' });
      if (target) ctx.sendCheerFromCheerDeckTop(target.holomem);
    },
  },
};
