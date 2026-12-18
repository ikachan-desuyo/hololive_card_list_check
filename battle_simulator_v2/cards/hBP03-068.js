/** 角巻わため (hBP03-068) 黄・Debut */
export default {
  number: 'hBP03-068',
  ai: { roleTags: ['ramp'], synergyWith: { names: ['わためいと'] } },
  arts: {
    'わためのうた': {
      *run(ctx) {
        if (ctx.holomems('self', { hasAttachment: { name: 'わためいと' } }).length === 0) return;
        yield* ctx.sendCheerFromArchive({
          target: { color: '黄' },
          optional: true,
          title: 'アーカイブから黄ホロメンに送るエールを選択（任意）',
        });
      },
    },
  },
};
