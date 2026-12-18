/** シオリ・ノヴェラ (hSD12-004) 青・1st・HP170 */
export default {
  number: 'hSD12-004',
  arts: {
    '不穏な忠告': { extraTargetZones: ['back'] },
    'Just a Humble, Kind Witch': {
      *run(ctx) {
        if (ctx.countCards('archive', { kind: 'support' }) < 4 || ctx.player.cheerDeck.length === 0) return;
        const target = yield ctx.chooseHolomem({ side: 'self', filter: { tag: 'Advent' }, title: 'エールデッキの上から1枚を送る#Adventホロメンを選択' });
        if (target) ctx.sendCheerFromCheerDeckTop(target.holomem);
      },
    },
  },
};
