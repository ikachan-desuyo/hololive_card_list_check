/** 鈴鳴つづり Debut（hBP10-073） */
export default {
  number: 'hBP10-073',
  collabEffect: {
    name: '荷物のお届け',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      yield* ctx.searchDeckToHand({
        match: { name: '鈴鳴つづり' },
        count: 2,
        upTo: true,
      });
      if (ctx.opponent.cheerDeck.length > 0 && ctx.holomems('opp').length > 0) {
        const entry = yield ctx.chooseHolomem({
          side: 'opp',
          title: '相手のエールデッキ上1枚を送る相手ホロメンを選択',
        });
        if (entry) ctx.sendCheersFromCheerDeckTop(entry.holomem, { count: 1, side: 'opp' });
      }
    },
  },
  ai: { roleTags: ['search', 'comboPiece'], synergyWith: { names: ['鈴鳴つづり'], tags: ['アソビ★まわり隊！'] } },
};
