/** 姫森ルーナ (hBP03-012) 白・1st */
export default {
  number: 'hBP03-012',
  bloomEffect: {
    name: '一緒に最高のライブにしようね',
    *run(ctx) {
      yield* ctx.buffHolomems({
        target: { hasAttachment: { supportType: 'ファン' } },
        select: 'choose',
        count: 1,
        kind: 'artsPlus',
        amount: 20,
        title: 'このターン アーツ+20する「ファンが付いているホロメン」を選択',
      });
    },
  },
};
