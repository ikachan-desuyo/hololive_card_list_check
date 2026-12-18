/** アユンダ・リス 1st（hBP10-022） */
function hasGBYOnStage(ctx) {
  const cols = ctx.ownStageCheerColors();
  return ['緑', '青', '黄'].every((c) => cols.includes(c));
}

export default {
  number: 'hBP10-022',
  collabEffect: {
    name: 'ホロIDのやんちゃ娘',
    *run(ctx) {
      const entry = yield ctx.chooseHolomem({
        side: 'self',
        title: 'HP30回復するホロメンを選択',
      });
      if (!entry || !hasGBYOnStage(ctx)) return;
      ctx.heal(entry.holomem, 30);
    },
  },
  arts: {
    'ちょっといたずらが好きなだけ': {
      dmgBonus: (ctx) => (ctx.cheerCountOfColor(ctx.sourceHolomem, '青') > 0 ? 20 : 0),
      *run(ctx) {
        if (ctx.cheerCountOfColor(ctx.sourceHolomem, '黄') > 0) ctx.draw(1);
      },
    },
  },
  ai: { roleTags: ['draw', 'wall'], synergyWith: { names: ['アユンダ・リス'], tags: ['ID1期生'] } },
};
