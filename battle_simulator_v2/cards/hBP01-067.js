/** 小鳥遊キアラ (hBP01-067) 赤・2nd */
export default {
  number: 'hBP01-067',
  ai: { roleTags: ['recycle', 'finisher'] },
  arts: {
    'マジェスティック・フェニックス': {
      *run(ctx) {
        const count = ctx.countCards('archive', { kind: 'holomen' });
        if (count > 0) ctx.addArtBonus(count * 10, 'アーカイブのホロメン枚数');
        yield* ctx.returnCardsToDeck({
          from: 'archive',
          match: { kind: 'holomen' },
          count: 6,
          dest: 'shuffle',
          order: false,
          title: 'デッキに戻すアーカイブのホロメンを選択（6枚）',
        });
      },
    },
  },
};
