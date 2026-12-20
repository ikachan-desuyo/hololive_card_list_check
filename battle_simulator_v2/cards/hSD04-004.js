/** 癒月ちょこ (hSD04-004) 紫・Debut・HP60 */
export default {
  number: 'hSD04-004',
  ai: { confirmValue: ({ engine, idx }) => (engine.state.players[idx].hand.length >= 2 ? 12 : -5), collabValue: ({ player }) => (player.hand.length > 0 && player.deck.length > 0 ? 20 : 0), },
  collabEffect: {
    name: '地獄盛りごはん',
    *run(ctx) {
      if (ctx.player.hand.length === 0) return;
      const ok = yield ctx.confirm('手札1枚をアーカイブして、デッキから#食べ物を持つイベントを手札に加えますか？');
      if (!ok) return;
      const paid = yield* ctx.payCost({ type: 'hand', count: 1, title: 'コスト: アーカイブする手札を選択' });
      if (!paid.paid) return;
      yield* ctx.searchDeckToHand({ match: { supportType: 'イベント', tag: '食べ物' }, count: 1, title: '手札に加える #食べ物 を持つイベントを選択' });
    },
  },
};
