/** 七詩ムメイ (hBP01-019) 白・1st */
export default {
  number: 'hBP01-019',
  ai: { roleTags: ['search'], synergyWith: { tags: ['Promise'] } },
  bloomEffect: {
    name: 'みんなと歌って踊りたい！',
    *run(ctx) {
      if (!ctx.isBloomLevel(ctx.sourceHolomem?.stack[1], 'Debut')) return;
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', buzz: false, level: ['Debut', '1st'], tag: 'Promise' },
        title: '手札に加える#Promiseの[Debut/1st]ホロメンを選択（Buzz以外）',
      });
    },
  },
};
