/** 戌神ころね (hSD03-010) 無色・Spot・HP70 */
export default {
  number: 'hSD03-010',
  ai: { collabValue: ({ engine, player }) => (player.center && engine._nameIs(player.center.stack[0], '猫又おかゆ') && player.deck.length > 0 ? 28 : 0) },
  collabEffect: {
    name: '泥棒建設インターン',
    *run(ctx) {
      if (ctx.findHolomems('self', { zone: 'center', name: '猫又おかゆ' }).length === 0) return;
      yield* ctx.searchDeckToHand({ match: { supportType: ['マスコット', 'ファン'] }, count: 1, title: '手札に加えるマスコット/ファンを選択' });
    },
  },
};
