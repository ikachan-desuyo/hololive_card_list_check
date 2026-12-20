/** 大空スバル (hBP06-078) 黄・Debut */
export default {
  number: 'hBP06-078',
  ai: { roleTags: ['search'], collabValue: ({ player, holomem }) => (player.oshi && (holomem?.cheers || []).length > 0 && player.deck.length > 0 ? 18 : 0), },
  collabEffect: {
    name: '地球&テラ',
    *run(ctx) {
      if (!ctx.player.oshi?.name) return;
      const paid = yield* ctx.payCost({
        type: 'selfCheer',
        count: 1,
        optional: true,
        title: 'エール1枚をアーカイブして、推しホロメンと同名のDebutホロメンを手札に加えますか？',
      });
      if (!paid.paid) return;
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', level: 'Debut', sameNameAs: 'oshi' },
        count: 1,
        title: `手札に加える〈${ctx.player.oshi.name}〉のDebutホロメンを選択（任意）`,
      });
    },
  },
};
