/** アーニャ・メルフィッサ (hBP04-007) 推しホロメン */
export default {
  number: 'hBP04-007',
  ai: { roleTags: ['search', 'ramp'], synergyWith: { names: ['古代武器'] } },
  oshiSkill: {
    aiSkip: (engine, idx) => {
      const p = engine.state.players[idx];
      return p.deck.length === 0 || engine._stageCount(p) === 0;
    },
    *run(ctx) {
      yield* ctx.searchDeckToAttach({
        match: { name: '古代武器' },
        triggerAttach: false,
        title: 'デッキから〈古代武器〉を選択',
      });
    },
  },
  spOshiSkill: {
    aiSkip: (engine, idx) => {
      const p = engine.state.players[idx];
      return !p.archive.some((c) => c.kind === 'cheer') || !engine._stageHolomems(p).some((h) => h.attachments.some((a) => engine._nameIs(a, '古代武器')));
    },
    ai: {
      value({ engine, player }) {
        const cheers = player.archive.filter((c) => c.kind === 'cheer').length;
        const hosts = engine._stageHolomems(player).filter((h) => h.attachments.some((a) => engine._nameIs(a, '古代武器'))).length;
        if (cheers === 0 || hosts === 0) return -10;
        return 20 + Math.min(cheers, hosts) * 12;
      },
    },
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
