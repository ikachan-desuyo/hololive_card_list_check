/** シオリ・ノヴェラ (hSD12-006) 青・1st・HP250・Buzz */
export default {
  number: 'hSD12-006',
  ai: { confirmValue: ({ engine, idx }) => (engine.state.players[idx].hand.filter((c) => c.kind === 'support').length >= 1 && engine.state.players[idx].hand.length >= 2 ? 12 : -5), bloomValue: ({ player }) => (player.hand.some((c) => c.kind === 'support') && player.deck.length > 0 ? 28 : 0), },
  bloomEffect: {
    name: 'A Study in Advent',
    *run(ctx) {
      if (!ctx.hasCards('hand', { kind: 'support' })) return;
      const ok = yield ctx.confirm('手札のサポートカード1枚をアーカイブして、デッキから#AdventのDebut/1stホロメンを手札に加えますか？');
      if (!ok) return;
      const paid = yield* ctx.payCost({ type: 'hand', match: { kind: 'support' }, count: 1, title: 'コスト: アーカイブするサポートカードを選択' });
      if (!paid.paid) return;
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', level: ['Debut', '1st'], tag: 'Advent' },
        count: 1,
        title: '手札に加える #Advent のDebut/1stホロメンを選択',
      });
    },
  },
  arts: {
    '初歩的なことよ': {
      *run(ctx) {
        yield* ctx.dealSpecialDamageTo({ amount: 20, title: '特殊ダメージ20を与える相手ホロメンを選択' });
      },
    },
  },
};
