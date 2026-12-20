/** 鈴鳴つづり（推し / hBP10-006） */
export default {
  number: 'hBP10-006',
  oshiSkill: {
    cost: 2,
    aiSkip(engine, idx) {
      const p = engine.state.players[idx];
      const opp = engine.state.players[1 - idx];
      return p.deck.length === 0 || opp.cheerDeck.length === 0 || engine._stageHolomems(opp).length === 0;
    },
    *run(ctx) {
      if (ctx.opponent.cheerDeck.length === 0) return;
      const entry = yield ctx.chooseHolomem({
        side: 'opp',
        title: '相手のエールデッキからエール2枚を送る相手ホロメンを選択',
        intent: 'cheerTarget',
      });
      if (!entry) return;
      const sent = ctx.sendCheersFromCheerDeckTop(entry.holomem, { count: 2, side: 'opp' });
      if (sent.length > 0) ctx.draw(sent.length);
    },
  },
  spOshiSkill: {
    cost: 2,
    aiSkip(engine, idx) {
      const opp = engine.state.players[1 - idx];
      return !engine._stageHolomems(opp).some((h) => h.cheers.length > 0);
    },
    *run(ctx) {
      const entry = yield ctx.chooseHolomem({
        side: 'opp',
        title: 'エール数×30の特殊ダメージを与える相手ホロメンを選択',
        intent: 'specialDamage',
        specialAmount: (e) => 30 * ctx.engine._cheerCountValue(e.holomem, 1 - ctx.playerIdx),
        noLifeOnDown: false,
        sourceCard: ctx.sourceCard,
      });
      if (!entry) return;
      const oppIdx = 1 - ctx.playerIdx;
      const count = ctx.engine._cheerCountValue(entry.holomem, oppIdx);
      if (count > 0) yield* ctx.dealSpecialDamage(entry, 30 * count);
    },
  },
  ai: {
    roleTags: ['draw', 'removal', 'finisher'],
    synergyWith: { names: ['鈴鳴つづり'], tags: ['アソビ★まわり隊！'] },
  },
};
