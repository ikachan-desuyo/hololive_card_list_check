/** ドッキリうさぎ (hBP06-088) サポート・イベント・LIMITED */
export default {
  number: 'hBP06-088',
  ai: { roleTags: ['disrupt'] },
  support: {
    canUse: (ctx) => (ctx.player.downedCardsLastOppTurn || []).length > 0
      && ctx.player.life.length < ctx.opponent.life.length
      && ctx.findHolomems('opp', { zone: ['center', 'collab'] }).length > 0,
    *run(ctx) {
      const entry = yield ctx.chooseHolomem({
        side: 'opp',
        filter: { zone: ['center', 'collab'] },
        title: 'バックへ下げる相手のセンター/コラボホロメンを選択',
      });
      if (entry) ctx.moveToBackRestedSkipReset(entry.holomem);
    },
  },
};
