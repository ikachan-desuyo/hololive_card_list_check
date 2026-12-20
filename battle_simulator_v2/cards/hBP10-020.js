/** アユンダ・リス Debut（hBP10-020） */
function hasGBYOnStage(ctx) {
  const cols = ctx.ownStageCheerColors();
  return ['緑', '青', '黄'].every((c) => cols.includes(c));
}

export default {
  number: 'hBP10-020',
  collabEffect: {
    name: '幅広い声質',
    *run(ctx) {
      if (!hasGBYOnStage(ctx)) return;
      yield* ctx.searchDeckToStage({
        match: { kind: 'holomen', level: 'Debut', name: 'アユンダ・リス' },
        count: 1,
      });
    },
  },
  arts: {
    'リスの歌、聴いてね！': {
      *run(ctx) {
        if (ctx.cheerCountOfColor(ctx.sourceHolomem, '緑') > 0) {
          ctx.draw(1);
        }
      },
    },
  },
  ai: { roleTags: ['search', 'draw'], synergyWith: { names: ['アユンダ・リス'], tags: ['ID1期生'] }, collabValue: ({ engine, idx, player }) => { if (player.deck.length === 0 || engine._stageCount(player) >= 6) return 0; const cols = engine._effectContext(idx).ownStageCheerColors(); return ['緑', '青', '黄'].every((c) => cols.includes(c)) ? 32 : 0; }, },
};
