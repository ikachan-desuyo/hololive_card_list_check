/** 白銀ノエル (hBP02-016) 白・1st */
export default {
  number: 'hBP02-016',
  ai: { roleTags: ['search'], synergyWith: { tags: ['3期生'] } },
  bloomEffect: {
    name: 'ノエちゃんの勇姿……',
    *run(ctx) {
      if (!ctx.isBloomLevel(ctx.sourceHolomem?.stack[1], 'Debut')) return;
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', level: ['Debut', '1st', 'Spot'], tag: '3期生' },
        title: '手札に加える#3期生の[Debut/1st/Spot]ホロメンを選択',
      });
    },
  },
};
