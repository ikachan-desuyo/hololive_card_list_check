/** 熱千めら 1st（hBP10-070） */
export default {
  number: 'hBP10-070',
  bloomEffect: {
    name: '火消しの心意気',
    *run(ctx) {
      yield* ctx.searchDeckToArchive({
        match: { kind: 'holomen', hasGift: true },
        min: 1,
        max: 3,
      });
    },
  },
  arts: {
    '見回りタイム': {
      *run(ctx) {
        if (ctx.countCards('archive', { kind: 'holomen', hasGift: true }) >= 4) {
          ctx.draw(1);
        }
      },
    },
  },
  ai: { roleTags: ['comboPiece', 'draw'], synergyWith: { names: ['熱千めら'], tags: ['アソビ★まわり隊！'] } },
};
