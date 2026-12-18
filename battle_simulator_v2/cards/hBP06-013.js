/** ラオーラ・パンテーラ (hBP06-013) 白・1st・Buzz */
export default {
  number: 'hBP06-013',
  ai: { roleTags: ['search', 'finisher'], synergyWith: { names: ['Chattino'], tags: ['絵'] } },
  bloomEffect: {
    name: 'CATCH ALL CHATTINI AROUND THE WORLD!!!',
    *run(ctx) {
      yield* ctx.searchDeckToHand({ match: { name: 'Chattino' }, count: 1, title: '手札に加える〈Chattino〉を選択' });
    },
  },
  arts: {
    '一緒に世界を征服しよう！': {
      *run(ctx) {
        if (!ctx.inSourceZone('center')) return;
        yield* ctx.addTurnBuff({
          target: { zone: 'collab', tag: '絵' },
          select: 'all',
          kind: 'artsPlus',
          amount: 20,
          description: 'このターン、#絵を持つコラボホロメンのアーツ+20',
        });
      },
    },
  },
};
