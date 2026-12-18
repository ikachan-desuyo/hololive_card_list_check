/** 不知火フレア (hBP05-063) 黄・Debut */
export default {
  number: 'hBP05-063',
  ai: { roleTags: ['search'] },
  collabEffect: {
    name: 'おうちでまったり',
    *run(ctx) {
      const paid = yield* ctx.payCost({
        type: 'selfCheer',
        count: 1,
        optional: true,
        title: 'エール1枚をアーカイブしてDebutホロメンをサーチしますか？',
      });
      if (!paid.paid) return;
      const stageNames = ctx.holomems('self').flatMap((e) => [e.top.name, ...(e.top.nameAliases || [])]);
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', level: 'Debut', excludeName: stageNames },
        count: 1,
        title: '手札に加えるDebutホロメンを選択（ステージにいない名前・任意）',
      });
    },
  },
};
