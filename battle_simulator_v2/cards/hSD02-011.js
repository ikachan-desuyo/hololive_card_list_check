/** 大神ミオ (hSD02-011) 無色・Spot・HP50 */
export default {
  number: 'hSD02-011',
  ai: { confirmValue: ({ engine, idx }) => (engine.state.players[idx].hand.filter((c) => c.kind === 'holomen').length >= 2 ? 12 : -5), collabValue: ({ engine, player }) => (player.cheerDeck.length > 0 && player.hand.some((c) => c.kind === 'holomen') && engine._stageHolomems(player).some((h) => engine._hasBloomLevel(h, 'Debut')) ? 22 : 0), },
  collabEffect: {
    name: 'おにけもの会',
    *run(ctx) {
      if (!ctx.hasCards('hand', { kind: 'holomen' }) || ctx.player.cheerDeck.length === 0) return;
      if (ctx.findHolomems('self', { level: 'Debut' }).length === 0) return;
      const ok = yield ctx.confirm('手札のホロメン1枚をアーカイブして、エールデッキの上から1枚をDebutホロメンに送りますか？');
      if (!ok) return;
      const paid = yield* ctx.payCost({ type: 'hand', match: { kind: 'holomen' }, count: 1, title: 'コスト: アーカイブする手札のホロメンを選択' });
      if (!paid.paid) return;
      const target = yield ctx.chooseHolomem({ side: 'self', filter: { level: 'Debut' }, title: 'エールを送るDebutホロメンを選択' });
      if (target) ctx.sendCheerFromCheerDeckTop(target.holomem);
    },
  },
};
