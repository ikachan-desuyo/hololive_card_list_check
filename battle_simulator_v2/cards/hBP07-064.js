/**
 * AZKi (hBP07-064) 紫・Debut・HP130
 * アーツ「ゆっくりしにおいで♡」(20): デッキから〈開拓者〉1枚を自〈AZKi〉に付ける
 */
export default {
  number: 'hBP07-064',
  arts: {
    'ゆっくりしにおいで♡': {
      *run(ctx) {
        yield* ctx.searchDeckToAttach({
          match: { name: '開拓者' },
          target: { name: 'AZKi' },
          count: 1,
          title: 'デッキから付ける〈開拓者〉を選択',
        });
      },
    },
  },
};
