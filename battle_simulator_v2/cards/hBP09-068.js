/**
 * 綺々羅々ヴィヴィ (hBP09-068) ホロメン・紫・1st (HP: 170)
 * アーツ「これ、試してみようかな」(紫紫 60):
 *   このホロメンに〈メイクアップ〉が付いているなら、自分のデッキから
 *   #FLOW GLOWを持つホロメン1枚を公開し、手札に加える。そしてデッキをシャッフルする。
 */
export default {
  number: 'hBP09-068',

  arts: {
    'これ、試してみようかな': {
      *run(ctx) {
        if (!ctx.hasAttachment(ctx.sourceHolomem, { name: 'メイクアップ' })) return;
        yield* ctx.searchDeckToHand({
          match: { kind: 'holomen', allTags: ['FLOW', 'GLOW'] },
          count: 1,
          reveal: true,
          shuffle: true,
          title: '手札に加える#FLOW GLOWを持つホロメンを選択',
        });
      },
    },
  },

  ai: {
    roleTags: ['search'],
    synergyWith: { names: ['綺々羅々ヴィヴィ', 'メイクアップ'], tags: ['FLOW', 'GLOW'] },
  },
};
