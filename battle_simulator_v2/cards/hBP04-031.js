/** セシリア・イマーグリーン (hBP04-031) 緑・2nd */
export default {
  number: 'hBP04-031',
  ai: { roleTags: ['ramp', 'finisher'], synergyWith: { tags: ['語学'] } },
  auraArtsPlus(src, target, engine) {
    if (src !== target) return 0;
    const ownerIdx = engine.state.players.findIndex((p) => engine._stageHolomems(p).includes(src));
    if (ownerIdx < 0) return 0;
    const opp = engine.state.players[1 - ownerIdx];
    const hasJpOrId = engine._stageHolomems(opp).some((h) => {
      const tags = h.stack?.[0]?.tags || [];
      return tags.includes('JP') || tags.includes('ID');
    });
    return hasJpOrId ? 30 : 0;
  },
  arts: {
    'マルチリンガル': {
      *run(ctx) {
        const target = yield ctx.chooseHolomem({
          side: 'self',
          filter: { zone: 'back', tag: '語学' },
          title: '#語学 のバックホロメンを選択',
        });
        if (!target) {
          ctx.shuffleCheerDeck();
          return;
        }
        yield* ctx.searchCheerDeckAndSend({
          match: { kind: 'cheer', sameColorAs: target },
          target: { only: target.holomem },
          count: 1,
        });
      },
    },
  },
};
