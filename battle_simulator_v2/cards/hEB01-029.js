/**
 * スプラッシュシュート (hEB01-029) サポート・イベント
 *
 * このカードは、自分のセンターホロメンとコラボホロメンが#サマーを持つホロメンでなければ使えない。
 * 相手のセンターホロメンかコラボホロメンに特殊ダメージ30を与える。
 * 自分の〈スプラッシュシュート〉はターンに1回しか使えない。
 */
export default {
  number: 'hEB01-029',
  support: {
    oncePerTurn: true,
    canUse(ctx) {
      if (ctx.oncePerTurnUsed('hEB01-029')) return false;
      const p = ctx.player;
      if (!p.center || !ctx.hasTag(p.center.stack[0], 'サマー')) return false;
      if (!p.collab || !ctx.hasTag(p.collab.stack[0], 'サマー')) return false;
      return ctx.findHolomems('opp', { zone: ['center', 'collab'] }).length > 0;
    },
    *run(ctx) {
      ctx.markOncePerTurn('hEB01-029');
      yield* ctx.dealSpecialDamageTo({
        side: 'opp',
        target: { zone: ['center', 'collab'] },
        count: 1,
        amount: 30,
      });
    },
  },
  ai: {
    playValue: 42,
    freePlay: true,
    roleTags: ['removal'],
    synergyWith: { tags: ['サマー'] },
  },
};
