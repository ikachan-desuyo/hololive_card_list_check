/** 癒月ちょこ (hSD04-001) 推しホロメン・紫 */
export default {
  number: 'hSD04-001',
  ai: { roleTags: ['draw'] },
  oshiSkill: {
    name: 'パープルマイク',
    aiSkip: (eng, idx) => { const c = eng.state.players[idx].center; return !c || c.rested || !eng._hasColor(c, '紫'); },
    *run(ctx) {
      yield* ctx.addTurnBuff({ target: { zone: 'center', color: '紫' }, select: 'all', kind: 'artsPlus', amount: 20, description: 'このターンの間、自分の紫センターホロメンのアーツ+20' });
    },
  },
  spOshiSkill: {
    name: 'カードチェンジ',
    aiSkip: (eng, idx) => { const p = eng.state.players[idx]; return p.deck.length === 0 && p.hand.length === 0; },
    ai: { value: ({ player }) => (player.deck.length >= 2 ? 22 : player.deck.length === 1 ? 10 : -10) },
    *run(ctx) {
      ctx.draw(2);
      if (ctx.player.hand.length === 0) return;
      yield* ctx.payCost({ type: 'hand', count: 1, ability: false, title: 'アーカイブする手札1枚を選択' });
    },
  },
};
