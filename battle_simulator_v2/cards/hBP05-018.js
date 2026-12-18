/** ベスティア・ゼータ (hBP05-018) 白・2nd */
export default {
  number: 'hBP05-018',
  ai: { roleTags: ['draw', 'search'], synergyWith: { tags: ['ID3期生'] } },
  arts: {
    '海に行こう！': {
      *run(ctx) {
        if (ctx.findHolomems('self', { buzz: true, tag: 'ID3期生' }).length > 0) ctx.draw(1);
      },
    },
    'Summer Vibes': {
      *onDownDealt(ctx) {
        yield* ctx.searchDeckToHand({
          match: { kind: 'holomen', level: '1st', tag: 'ID3期生' },
          count: 1,
          title: '手札に加える #ID3期生 の1stホロメンを選択（任意）',
        });
      },
    },
  },
};
