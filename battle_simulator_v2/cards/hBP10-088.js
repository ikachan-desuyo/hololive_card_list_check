/** お届け先（ターゲット）は――あなた、ですねっ？（イベント LIMITED / hBP10-088） */
// 注: カードテキストは「#アソビ★まわり隊」だが DB タグは「アソビ★まわり隊！」（全角！付き）
function stageCheerTotal(ctx, side) {
  const idx = side === 'opp' ? 1 - ctx.playerIdx : ctx.playerIdx;
  return ctx.holomems(side).reduce((s, e) => s + ctx.engine._cheerCountValue(e.holomem, idx), 0);
}

export default {
  number: 'hBP10-088',
  support: {
    canUse(ctx) {
      const holos = ctx.holomems('self');
      if (holos.length === 0 || !holos.every((e) => ctx.hasTag(e.top, 'アソビ★まわり隊！'))) return false;
      return ctx.player.deck.length > 0
        || (stageCheerTotal(ctx, 'self') < stageCheerTotal(ctx, 'opp') && ctx.holomems('opp').length > 0);
    },
    *run(ctx) {
      ctx.draw(2);
      if (stageCheerTotal(ctx, 'self') < stageCheerTotal(ctx, 'opp')) {
        yield* ctx.dealSpecialDamageTo({ target: null, amount: 20 });
      }
    },
  },
  ai: { roleTags: ['draw', 'removal'], playValue: 80, synergyWith: { tags: ['アソビ★まわり隊！'] } },
};
