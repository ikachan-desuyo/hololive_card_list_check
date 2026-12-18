/** さくらみこ (hBP03-029) 赤・1st */
export default {
  number: 'hBP03-029',
  ai: { roleTags: ['search'], synergyWith: { names: ['35P'] } },
  bloomEffect: {
    name: 'にぇ',
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { name: '35P' },
        title: 'デッキから〈35P〉1枚を公開して手札に加える',
        skipLabel: '加えない',
      });
    },
  },
  arts: {
    '35Pと記念写真': {
      dmgBonus(ctx) {
        return ctx.hasAttachment(ctx.sourceHolomem, { name: '35P' }) ? 30 : 0;
      },
    },
  },
};
