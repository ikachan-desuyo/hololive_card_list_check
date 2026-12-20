/** ベスティア・ゼータ (hBP01-026) 白・1st */
export default {
  number: 'hBP01-026',
  ai: { roleTags: ['search'], synergyWith: { tags: ['ID3期生'] }, bloomValue: ({ engine, player, holomem }) => (holomem && engine._hasBloomLevel(holomem, 'Debut') && player.deck.length > 0 ? 40 : 0), },
  bloomEffect: {
    name: '新たな運命',
    *run(ctx) {
      if (!ctx.isBloomLevel(ctx.sourceHolomem?.stack[1], 'Debut')) return;
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', buzz: false, level: ['Debut', '1st'], tag: 'ID3期生' },
        title: '手札に加える #ID3期生 のBuzz以外のDebut/1stホロメンを選択',
      });
    },
  },
};
