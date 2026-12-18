/** アーニャ・メルフィッサ (hBP04-007) 推しホロメン */
export default {
  number: 'hBP04-007',
  ai: { roleTags: ['search', 'ramp'], synergyWith: { names: ['古代武器'] } },
  oshiSkill: {
    *run(ctx) {
      yield* ctx.searchDeckToAttach({
        match: { name: '古代武器' },
        triggerAttach: false,
        title: 'デッキから〈古代武器〉を選択',
      });
    },
  },
  spOshiSkill: {
    *run(ctx) {
      const count = ctx.findHolomems('self', { hasAttachment: { name: '古代武器' } }).length;
      if (count === 0) return;
      yield* ctx.sendCheerFromArchive({
        target: { hasAttachment: { name: '古代武器' } },
        eachTarget: true,
        min: count,
        max: count,
        title: '〈古代武器〉付きのホロメンへ送るエールを選択',
      });
    },
  },
};
