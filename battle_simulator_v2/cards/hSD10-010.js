/** 響咲リオナ (hSD10-010) 無色・Spot・HP170 */
export default {
  number: 'hSD10-010',
  ai: { confirmValue: ({ engine, idx }) => (engine.state.players[idx].hand.length >= 2 ? 12 : -5), collabValue: ({ player }) => (player.hand.length > 0 && player.deck.length > 0 ? 22 : 0), },
  collabEffect: {
    name: '私の元においで～っ',
    *run(ctx) {
      const match = { kind: 'holomen', allTags: ['FLOW', 'GLOW'], hasCollabEffect: true };
      if (!ctx.hasCards('hand')) return;
      const paid = yield* ctx.payCost({ type: 'hand', count: 1, optional: true, title: '手札1枚をアーカイブして #FLOW GLOW のコラボ効果持ちホロメンをサーチしますか？' });
      if (!paid.paid) return;
      yield* ctx.searchDeckToHand({ match, count: 1, title: '手札に加える [コラボエフェクト + #FLOW GLOW ホロメン] を選択' });
    },
  },
  arts: {
    'RIONA IN DA HOUSE～!': {
      dmgBonus: (ctx) => (ctx.findHolomems('self', { level: '2nd', allTags: ['FLOW', 'GLOW'] }).length > 0 ? 30 : 0),
    },
  },
};
