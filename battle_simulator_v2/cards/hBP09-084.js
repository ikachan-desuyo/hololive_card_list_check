/**
 * 夏色まつり (hBP09-084) ホロメン・黄・Debut (HP: 110)
 * コラボエフェクト「サプライズなプレゼント」:
 *   自分の手札のLIMITEDのサポート1枚をアーカイブできる：
 *   自分のデッキから、Debut〈夏色まつり〉1～2枚をステージに出す。そしてデッキをシャッフルする。
 */
export default {
  number: 'hBP09-084',

  collabEffect: {
    name: 'サプライズなプレゼント',
    *run(ctx) {
      const paid = yield* ctx.payCost({
        type: 'hand',
        match: { kind: 'support', limited: true },
        count: 1,
        optional: true,
        title: '手札のLIMITEDサポート1枚をアーカイブしてDebut〈夏色まつり〉を1～2枚出しますか？',
      });
      if (!paid.paid) return;
      yield* ctx.searchDeckToStage({
        match: { kind: 'holomen', name: '夏色まつり', level: 'Debut' },
        min: 1,
        max: 2,
        reveal: true,
        shuffle: true,
        title: 'ステージに出すDebut〈夏色まつり〉を選択',
      });
    },
  },

  ai: {
    roleTags: ['search'],
    synergyWith: { names: ['夏色まつり'], tags: ['1期生'] },
    confirmValue: ({ player }) => (player.back?.length < 4 ? 2 : -1),
  },
};
