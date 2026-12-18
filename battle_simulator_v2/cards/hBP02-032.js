/** 宝鐘マリン (hBP02-032) 赤・1st */
export default {
  number: 'hBP02-032',
  ai: { roleTags: ['search'], synergyWith: { names: ['宝鐘マリン'] } },
  bloomEffect: {
    name: '宝鐘の海賊団',
    *run(ctx) {
      yield* ctx.withOncePerTurn('hBP02-032:宝鐘の海賊団', function* () {
        yield* ctx.searchDeckToHand({
          match: { name: '宝鐘マリン' },
          title: 'デッキから〈宝鐘マリン〉1枚を公開して手札に加える',
        });
      });
    },
  },
};
