/** 熱千めら Debut（hBP10-069） */
export default {
  number: 'hBP10-069',
  // ギフト: 「アソビ」心 ([ターンに1回] アーツダメージを受けた時1ドロー)
  triggers: {
    onArtsDamageReceived(ctx) {
      const key = `hBP10-069:gift:${ctx.sourceHolomem?.uid ?? 'x'}`;
      if (ctx.oncePerTurnUsed(key)) return;
      ctx.markOncePerTurn(key);
      ctx.draw(1);
    },
  },
  ai: { roleTags: ['draw', 'wall'], synergyWith: { names: ['熱千めら'], tags: ['アソビ★まわり隊！'] } },
};
