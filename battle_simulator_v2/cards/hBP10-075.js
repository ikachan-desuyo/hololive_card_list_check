/** 鈴鳴つづり 1st（hBP10-075） */
export default {
  number: 'hBP10-075',
  bloomEffect: {
    name: 'どんどん届けちゃいますよ？',
    *run(ctx) {
      const key = 'hBP10-075:bloom:どんどん届けちゃいますよ？';
      if (ctx.oncePerTurnUsed(key)) return;
      if (ctx.opponent.cheerDeck.length === 0 || ctx.holomems('opp').length === 0) return;
      const ok = yield ctx.confirm('相手のエールデッキの上から1枚を相手のホロメンに送り、特殊ダメージ30を与えますか？', '送る', '送らない');
      if (!ok) return;
      const entry = yield ctx.chooseHolomem({
        side: 'opp',
        title: 'エールを送り特殊ダメージ30を与える相手ホロメンを選択',
        intent: 'specialDamage',
        specialAmount: 30,
        noLifeOnDown: false,
        sourceHolomem: ctx.sourceHolomem,
        sourceCard: ctx.sourceCard,
      });
      if (!entry) return;
      ctx.markOncePerTurn(key);
      const sent = ctx.sendCheersFromCheerDeckTop(entry.holomem, { count: 1, side: 'opp' });
      if (sent.length > 0) yield* ctx.dealSpecialDamage(entry, 30);
    },
  },
  arts: {
    'お届け先（ターゲット）はあなた': {
      dmgBonus(ctx) {
        const oppIdx = 1 - ctx.playerIdx;
        const oppCheers = ctx.holomems('opp').reduce((s, e) => s + ctx.engine._cheerCountValue(e.holomem, oppIdx), 0);
        return oppCheers >= 5 ? 30 : 0;
      },
    },
  },
  ai: { roleTags: ['removal', 'comboPiece'], synergyWith: { names: ['鈴鳴つづり'], tags: ['アソビ★まわり隊！'] }, bloomValue: ({ engine, idx, opp }) => (!engine.state.modifiers.some((m) => m.kind === 'oncePerTurnUsed' && m.key === 'hBP10-075:bloom:どんどん届けちゃいますよ？' && m.ownerIdx === idx) && opp.cheerDeck.length > 0 && engine._stageHolomems(opp).length > 0 ? 28 : 0), },
};
