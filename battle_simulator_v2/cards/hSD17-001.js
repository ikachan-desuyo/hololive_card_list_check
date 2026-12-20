/** 星街すいせい (hSD17-001) 推しホロメン・青 */
const centerIsSuisei = (eng, idx) => { const c = eng.state.players[idx].center; return !!(c && eng._nameIs(c.stack[0], '星街すいせい')); };

export default {
  number: 'hSD17-001',
  ai: { roleTags: ['ramp', 'removal'] },
  oshiSkill: {
    name: '張り切ってがんばろーー!!!',
    aiSkip: (eng, idx) => { const p = eng.state.players[idx]; return eng._stageHolomems(p).length === 0 || p.cheerDeck.length === 0; },
    *run(ctx) {
      if (ctx.player.cheerDeck.length === 0) return;
      const dest = yield ctx.chooseHolomem({ side: 'self', title: 'エールデッキの上から1枚を送るホロメンを選択' });
      if (dest) ctx.sendCheerFromCheerDeckTop(dest.holomem);
    },
  },
  spOshiSkill: {
    name: '流れ星',
    aiSkip: (eng, idx) => !centerIsSuisei(eng, idx) || eng.state.players[1 - idx].back.length === 0,
    ai: {
      value({ engine, opp }) {
        if (opp.back.length === 0) return -20;
        return opp.back.some((t) => engine.effectiveHp(t) - (t.damage || 0) <= 50) ? 80 : 32;
      },
    },
    *run(ctx) {
      if (!centerIsSuisei(ctx.engine, ctx.playerIdx)) return;
      yield* ctx.dealSpecialDamageTo({ target: { zone: 'back' }, amount: 50, title: '特殊ダメージ50を与える相手のバックホロメンを選択' });
    },
  },
};
