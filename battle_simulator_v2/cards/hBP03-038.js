/** モココ・アビスガード (hBP03-038) 赤・1st */
export default {
  number: 'hBP03-038',
  ai: { roleTags: ['search'], synergyWith: { names: ['フワワ・アビスガード'] }, bloomValue: ({ engine, player, holomem }) => (holomem && engine._hasBloomLevel(holomem, 'Debut') && player.deck.length > 0 ? 40 : 0), },
  bloomEffect: {
    name: '遊びの時間だー！',
    *run(ctx) {
      const prev = ctx.sourceHolomem?.stack?.[1];
      if (!prev || !ctx.isBloomLevel(prev, 'Debut')) return;
      yield* ctx.searchDeckToHand({
        match: { name: 'フワワ・アビスガード', level: '1st' },
        title: '手札に加える1stホロメンの〈フワワ・アビスガード〉を選択',
      });
    },
  },
};
